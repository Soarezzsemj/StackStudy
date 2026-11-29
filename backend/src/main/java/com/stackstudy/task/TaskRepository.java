package com.stackstudy.task;

import com.stackstudy.task.TaskEnums.Status;
import com.stackstudy.task.TaskEnums.Type;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

/** Toda busca filtra por {@code userId} (ver {@link TaskSpecs#ownedBy}). */
public interface TaskRepository extends JpaRepository<Task, UUID>, JpaSpecificationExecutor<Task> {

  Optional<Task> findByIdAndUserId(UUID id, UUID userId);

  /** Projeção da contagem agrupada por matéria. */
  interface SubjectTaskCount {
    UUID getSubjectId();

    long getTotal();
  }

  /** Pendentes (não feitas) por matéria, numa consulta só. */
  @Query(
      """
      select t.subjectId as subjectId, count(t) as total from Task t
      where t.userId = :userId and t.status <> :done and t.subjectId in :subjectIds
      group by t.subjectId
      """)
  List<SubjectTaskCount> countPendingBySubject(
      @Param("userId") UUID userId,
      @Param("subjectIds") Collection<UUID> subjectIds,
      @Param("done") Status done);

  default List<SubjectTaskCount> countPendingBySubject(UUID userId, Collection<UUID> subjectIds) {
    return countPendingBySubject(userId, subjectIds, Status.DONE);
  }

  // -------------------------------------------------------------------------
  // Quadro (Fase 15): posições por usuário e status, pelo índice (user_id, status, position).
  // -------------------------------------------------------------------------

  /**
   * Trava a linha do usuário até o fim da transação: dois movimentos do mesmo usuário ao mesmo
   * tempo (duas abas) esperam um pelo outro e não calculam a mesma posição.
   */
  @Query(value = "SELECT id FROM users WHERE id = :userId FOR UPDATE", nativeQuery = true)
  List<UUID> lockOwner(@Param("userId") UUID userId);

  @Query("select t.position from Task t where t.id = :id")
  Integer positionOf(@Param("id") UUID id);

  /** Maior posição da coluna (sem a tarefa que está sendo movida). */
  @Query(
      """
      select max(t.position) from Task t
      where t.userId = :userId and t.status = :status and t.id <> :excludeId
      """)
  Integer maxPosition(
      @Param("userId") UUID userId,
      @Param("status") Status status,
      @Param("excludeId") UUID excludeId);

  /** Menor posição da coluna (para pôr uma tarefa no topo). */
  @Query(
      """
      select min(t.position) from Task t
      where t.userId = :userId and t.status = :status and t.id <> :excludeId
      """)
  Integer minPosition(
      @Param("userId") UUID userId,
      @Param("status") Status status,
      @Param("excludeId") UUID excludeId);

  /** Maior posição abaixo de {@code below}: a vizinha de cima de quem está em {@code below}. */
  @Query(
      """
      select max(t.position) from Task t
      where t.userId = :userId and t.status = :status and t.id <> :excludeId
        and t.position < :below
      """)
  Integer maxPositionBelow(
      @Param("userId") UUID userId,
      @Param("status") Status status,
      @Param("excludeId") UUID excludeId,
      @Param("below") int below);

  /** A coluna tem tarefas sem posição manual? (ficam depois das com posição) */
  @Query(
      """
      select count(t) > 0 from Task t
      where t.userId = :userId and t.status = :status and t.id <> :excludeId
        and t.position is null
      """)
  boolean hasUnpositioned(
      @Param("userId") UUID userId,
      @Param("status") Status status,
      @Param("excludeId") UUID excludeId);

  /**
   * Reindexa uma coluna numa instrução só, mantendo a ordem que o quadro mostra (a mesma de {@code
   * TaskService.BOARD_ORDER}): posições 1×gap, 2×gap, ... A tarefa movida fica de fora. Só roda
   * quando o espaço entre posições acaba ou a coluna ainda tem tarefas sem posição.
   */
  @Modifying
  @Query(
      value =
          """
          UPDATE tasks t SET position = r.rn * :gap
          FROM (
              SELECT id, row_number() OVER (
                  ORDER BY position ASC NULLS LAST, completed_at DESC NULLS FIRST,
                           due_date ASC NULLS LAST, created_at ASC, id ASC) AS rn
              FROM tasks
              WHERE user_id = :userId AND status = :status AND id <> :excludeId
          ) r
          WHERE t.id = r.id
          """,
      nativeQuery = true)
  int reindexColumn(
      @Param("userId") UUID userId,
      @Param("status") String status,
      @Param("excludeId") UUID excludeId,
      @Param("gap") int gap);

  // -------------------------------------------------------------------------
  // Cockpit:tudo pelo índice (user_id, status, due_date); status em aberto = TODO ou DOING.
  // -------------------------------------------------------------------------

  /** [tarefa, nome da matéria, cor] em aberto com prazo antes de {@code before}, por prazo. */
  @Query(
      """
      select t, s.name, s.color from Task t left join Subject s on s.id = t.subjectId
      where t.userId = :userId and t.status in :open and t.dueAt < :before
      order by t.dueAt asc
      """)
  List<Object[]> findOpenDueBefore(
      @Param("userId") UUID userId,
      @Param("open") Collection<Status> open,
      @Param("before") Instant before,
      Pageable page);

  /** [atrasadas, com prazo entre agora e {@code until}] em aberto, numa consulta. */
  @Query(
      """
      select coalesce(sum(case when t.dueAt < :now then 1 else 0 end), 0),
             coalesce(sum(case when t.dueAt >= :now then 1 else 0 end), 0)
      from Task t
      where t.userId = :userId and t.status in :open and t.dueAt < :until
      """)
  List<Object[]> countOpenDue(
      @Param("userId") UUID userId,
      @Param("open") Collection<Status> open,
      @Param("now") Instant now,
      @Param("until") Instant until);

  /** [prova, nome da matéria, cor] em aberto mais próxima a partir de agora (qualquer data). */
  @Query(
      """
      select t, s.name, s.color from Task t left join Subject s on s.id = t.subjectId
      where t.userId = :userId and t.status in :open and t.type = :type and t.dueAt >= :now
      order by t.dueAt asc
      """)
  List<Object[]> findNextOfType(
      @Param("userId") UUID userId,
      @Param("open") Collection<Status> open,
      @Param("type") Type type,
      @Param("now") Instant now,
      Pageable page);
}
