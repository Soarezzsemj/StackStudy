package com.stackstudy.task;

import com.stackstudy.common.error.ApiException;
import com.stackstudy.common.error.ErrorCode;
import com.stackstudy.common.security.CurrentUser;
import com.stackstudy.common.web.PageResponse;
import com.stackstudy.subject.SubjectRepository;
import com.stackstudy.task.TaskEnums.ListOrder;
import com.stackstudy.task.TaskEnums.Priority;
import com.stackstudy.task.TaskEnums.Status;
import com.stackstudy.task.TaskEnums.Type;
import com.stackstudy.task.dto.TaskMoveRequest;
import com.stackstudy.task.dto.TaskRequest;
import com.stackstudy.task.dto.TaskResponse;
import java.time.Clock;
import java.util.OptionalInt;
import java.util.UUID;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class TaskService {

  /**
   * Prazo mais próximo primeiro; no Postgres, ASC já põe os nulos (sem prazo) no fim. Desempate por
   * criação e id para a paginação ser estável.
   */
  static final Sort ORDER =
      Sort.by(Sort.Order.asc("dueAt"), Sort.Order.asc("createdAt"), Sort.Order.asc("id"));

  /**
   * Ordem do quadro (Fase 15): posição manual primeiro (ASC já põe as sem posição no fim); depois a
   * conclusão mais recente (só a coluna "Feita" tem {@code completedAt}; DESC põe nulos antes, o
   * que não muda nada nas outras colunas) e o prazo. Igual à ordem de {@code
   * TaskRepository.reindexColumn}.
   */
  static final Sort BOARD_ORDER =
      Sort.by(
          Sort.Order.asc("position"),
          Sort.Order.desc("completedAt"),
          Sort.Order.asc("dueAt"),
          Sort.Order.asc("createdAt"),
          Sort.Order.asc("id"));

  /** Id que nunca existe, para "sem tarefa a excluir" nas consultas de posição. */
  private static final UUID NO_TASK = new UUID(0L, 0L);

  private final TaskRepository tasks;
  private final SubjectRepository subjects;
  private final CurrentUser currentUser;
  private final Clock clock;

  public TaskService(
      TaskRepository tasks, SubjectRepository subjects, CurrentUser currentUser, Clock clock) {
    this.tasks = tasks;
    this.subjects = subjects;
    this.currentUser = currentUser;
    this.clock = clock;
  }

  @Transactional(readOnly = true)
  public PageResponse<TaskResponse> list(TaskFilter filter, ListOrder order, int page, int size) {
    Sort sort = order == ListOrder.BOARD ? BOARD_ORDER : ORDER;
    return PageResponse.from(
        tasks.findAll(
            TaskSpecs.ownedBy(currentUser.id(), filter), PageRequest.of(page, size, sort)),
        TaskResponse::from);
  }

  @Transactional(readOnly = true)
  public TaskResponse get(UUID id) {
    return TaskResponse.from(findOwned(id));
  }

  @Transactional
  public TaskResponse create(TaskRequest request) {
    Task task = new Task(currentUser.id(), request.title().trim());
    apply(task, request);
    return TaskResponse.from(tasks.save(task));
  }

  @Transactional
  public TaskResponse update(UUID id, TaskRequest request) {
    Task task = findOwned(id);
    apply(task, request);
    // Flush para o updatedAt da resposta já sair atualizado.
    return TaskResponse.from(tasks.saveAndFlush(task));
  }

  @Transactional
  public TaskResponse changeStatus(UUID id, Status status) {
    Task task = findOwned(id);
    Status previous = task.getStatus();
    task.changeStatus(status, clock.instant());
    placeAfterStatusChange(task, previous);
    return TaskResponse.from(tasks.saveAndFlush(task));
  }

  /**
   * Move no quadro: troca o status (com {@code completedAt}, como a conclusão normal) e põe a
   * tarefa logo antes de {@code beforeTaskId} (ou no fim). Só a tarefa movida é gravada, salvo
   * quando o espaço entre posições acaba: aí a coluna de destino é reindexada numa instrução.
   */
  @Transactional
  public TaskResponse move(UUID id, TaskMoveRequest request) {
    UUID userId = currentUser.id();
    UUID beforeId = request.beforeTaskId();
    if (id.equals(beforeId)) {
      throw ApiException.invalidField("beforeTaskId", "must be another task");
    }
    tasks.lockOwner(userId);
    Task task = findOwned(id);
    if (beforeId != null) {
      // Tarefa de outro usuário parece não existir (404), como em todo o resto.
      Task before = findOwned(beforeId);
      if (before.getStatus() != request.status()) {
        throw new ApiException(
            ErrorCode.TASK_NOT_IN_COLUMN, "beforeTaskId is not in the target column");
      }
    }
    int position = positionFor(userId, request.status(), id, beforeId);
    task.moveTo(request.status(), position, clock.instant());
    return TaskResponse.from(tasks.saveAndFlush(task));
  }

  @Transactional
  public void delete(UUID id) {
    tasks.delete(findOwned(id));
  }

  /** Tenta achar um espaço livre; se não houver, reindexa a coluna uma vez e tenta de novo. */
  private int positionFor(UUID userId, Status status, UUID movingId, UUID beforeId) {
    OptionalInt position = tryPosition(userId, status, movingId, beforeId);
    if (position.isEmpty()) {
      tasks.reindexColumn(userId, status.name(), movingId, BoardPositions.GAP);
      position = tryPosition(userId, status, movingId, beforeId);
    }
    // Depois de reindexar sempre há espaço (posições de GAP em GAP).
    return position.orElseThrow(() -> new IllegalStateException("No room after reindexing"));
  }

  private OptionalInt tryPosition(UUID userId, Status status, UUID movingId, UUID beforeId) {
    if (beforeId == null) {
      // Fim da coluna: depois de todas, inclusive das que ainda não têm posição.
      if (tasks.hasUnpositioned(userId, status, movingId)) {
        return OptionalInt.empty();
      }
      return BoardPositions.between(tasks.maxPosition(userId, status, movingId), null);
    }
    Integer next = tasks.positionOf(beforeId);
    if (next == null) {
      // A vizinha ainda está na parte ordenada por prazo: a coluna ganha posições primeiro.
      return OptionalInt.empty();
    }
    Integer prev = tasks.maxPositionBelow(userId, status, movingId, next);
    return BoardPositions.between(prev, next);
  }

  /**
   * Status trocado fora do quadro (lista, diálogo, criação): a posição antiga era de outra coluna.
   * Em "Feita" a tarefa vai para o topo (o quadro mostra as 20 primeiras); nas outras fica sem
   * posição, ordenada por prazo depois das que têm ordem manual.
   */
  private void placeAfterStatusChange(Task task, Status previous) {
    if (task.getStatus() == previous && task.getId() != null) {
      return;
    }
    Integer position = null;
    if (task.getStatus() == Status.DONE) {
      UUID exclude = task.getId() == null ? NO_TASK : task.getId();
      Integer top = tasks.minPosition(task.getUserId(), Status.DONE, exclude);
      OptionalInt above = top == null ? OptionalInt.empty() : BoardPositions.between(null, top);
      if (above.isPresent()) {
        position = above.getAsInt();
      }
    }
    task.place(position);
  }

  private void apply(Task task, TaskRequest request) {
    UUID subjectId = request.subjectId();
    if (subjectId != null && !subjects.existsOwned(subjectId, currentUser.id())) {
      // Matéria de outro usuário parece não existir.
      throw ApiException.notFound("Subject");
    }
    task.update(
        subjectId,
        request.title().trim(),
        blankToNull(request.description()),
        request.type() == null ? Type.OTHER : request.type(),
        request.priority() == null ? Priority.MEDIUM : request.priority(),
        request.dueAt(),
        Boolean.TRUE.equals(request.dueAllDay()));
    Status previous = task.getStatus();
    task.changeStatus(request.status() == null ? Status.TODO : request.status(), clock.instant());
    placeAfterStatusChange(task, previous);
  }

  private Task findOwned(UUID id) {
    return tasks
        .findByIdAndUserId(id, currentUser.id())
        .orElseThrow(() -> ApiException.notFound("Task"));
  }

  private static String blankToNull(String value) {
    return value == null || value.isBlank() ? null : value.strip();
  }
}
