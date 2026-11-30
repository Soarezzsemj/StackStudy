package com.stackstudy.studyplan;

import com.stackstudy.ai.AiKind;
import com.stackstudy.ai.AiProperties;
import com.stackstudy.ai.AiQuotaService;
import com.stackstudy.ai.AiService;
import com.stackstudy.ai.AiService.Generated;
import com.stackstudy.ai.AiService.Ready;
import com.stackstudy.ai.dto.AiDtos.UsageAfter;
import com.stackstudy.billing.BillingProperties.StudyPlanLevel;
import com.stackstudy.billing.Entitlements;
import com.stackstudy.common.error.ApiException;
import com.stackstudy.common.error.ErrorCode;
import com.stackstudy.material.MaterialText;
import com.stackstudy.quiz.QuizService;
import com.stackstudy.quiz.dto.QuizDtos.SubjectTopic;
import com.stackstudy.studyplan.StudyPlanRepository.ItemRow;
import com.stackstudy.studyplan.StudyPlanRepository.PlanRow;
import com.stackstudy.studyplan.StudyPlanScheduler.Block;
import com.stackstudy.studyplan.StudyPlanScheduler.ItemKind;
import com.stackstudy.studyplan.StudyPlanScheduler.NoTimeException;
import com.stackstudy.studyplan.StudyPlanScheduler.TopicWeight;
import com.stackstudy.studyplan.StudyPlanTask.Ordering;
import com.stackstudy.studyplan.dto.StudyPlanDtos.CreatePlanRequest;
import com.stackstudy.studyplan.dto.StudyPlanDtos.CreateTasksRequest;
import com.stackstudy.studyplan.dto.StudyPlanDtos.CreateTasksResponse;
import com.stackstudy.studyplan.dto.StudyPlanDtos.DayView;
import com.stackstudy.studyplan.dto.StudyPlanDtos.ItemInput;
import com.stackstudy.studyplan.dto.StudyPlanDtos.ItemView;
import com.stackstudy.studyplan.dto.StudyPlanDtos.PlanSummary;
import com.stackstudy.studyplan.dto.StudyPlanDtos.PlanView;
import com.stackstudy.studyplan.dto.StudyPlanDtos.StudyPlanConfig;
import com.stackstudy.studyplan.dto.StudyPlanDtos.TaskInput;
import com.stackstudy.studyplan.dto.StudyPlanDtos.UpdateItemsRequest;
import com.stackstudy.subject.Subject;
import com.stackstudy.subject.SubjectRepository;
import com.stackstudy.task.TaskEnums.Priority;
import com.stackstudy.task.TaskEnums.Status;
import com.stackstudy.task.TaskEnums.Type;
import com.stackstudy.task.TaskService;
import com.stackstudy.task.dto.TaskRequest;
import jakarta.persistence.EntityManager;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Plano de estudo (Fase 20). Gerar = uma chamada de IA (só ordem e peso dos tópicos), cobrada pela
 * versão (simples ou completa); as datas são montadas pelo {@link StudyPlanScheduler}. Ler, editar,
 * apagar e criar tarefas não usam IA nem cota. Tarefas na The Stack só com confirmação explícita
 * ({@link #createTasks}), com limite por vez e sem duplicar.
 *
 * <p>Tudo pelo usuário logado; plano ou matéria de outro usuário = 404. Como o resto de {@code
 * /api/ai/**}, IA desligada para o usuário = 404.
 */
@Service
public class StudyPlanService {

  static final LocalTime DEFAULT_DAY_START = LocalTime.of(19, 0);

  /** Folga entre o fim da última aula e o primeiro bloco (com "usar horários"). */
  static final int AFTER_CLASS_MINUTES = 30;

  private final AiService ai;
  private final AiQuotaService quota;
  private final AiProperties aiProperties;
  private final StudyPlanProperties properties;
  private final StudyPlanRepository repo;
  private final SubjectRepository subjects;
  private final QuizService quiz;
  private final TaskService tasks;
  private final Clock clock;
  private final EntityManager entityManager;
  private final Entitlements entitlements;

  public StudyPlanService(
      AiService ai,
      AiQuotaService quota,
      AiProperties aiProperties,
      StudyPlanProperties properties,
      StudyPlanRepository repo,
      SubjectRepository subjects,
      QuizService quiz,
      TaskService tasks,
      Clock clock,
      EntityManager entityManager,
      Entitlements entitlements) {
    this.ai = ai;
    this.quota = quota;
    this.aiProperties = aiProperties;
    this.properties = properties;
    this.repo = repo;
    this.subjects = subjects;
    this.quiz = quiz;
    this.tasks = tasks;
    this.clock = clock;
    this.entityManager = entityManager;
    this.entitlements = entitlements;
  }

  public StudyPlanConfig config() {
    Ready ready = ai.currentReady();
    return new StudyPlanConfig(
        allowed(PlanVersion.SIMPLE, ready),
        allowed(PlanVersion.FULL, ready),
        costOf(PlanVersion.SIMPLE),
        costOf(PlanVersion.FULL),
        properties.maxDays(),
        MaterialText.MAX_TOPICS,
        properties.maxTasksPerRequest(),
        properties.maxItems());
  }

  /** Tópicos já vistos nas questões da matéria (do material enviado e das notas), com acerto. */
  public List<SubjectTopic> topics(UUID subjectId) {
    UUID userId = ai.requireVisible();
    return quiz.topicsOfSubject(userId, subjectId, 50);
  }

  int costOf(PlanVersion version) {
    return version == PlanVersion.SIMPLE
        ? properties.simpleUnits()
        : aiProperties.costOf(AiKind.STUDY_PLAN);
  }

  // ---------------------------------------------------------------------------
  // Gerar
  // ---------------------------------------------------------------------------

  public PlanView create(CreatePlanRequest request, String tz) {
    Ready ready = ai.currentReady();
    UUID userId = ready.userId();
    PlanVersion version = request.version();
    if (!allowed(version, ready)) {
      throw new ApiException(
          ErrorCode.AI_PLAN_REQUIRED, "This plan version is not available on your plan");
    }
    Subject subject =
        subjects
            .findOwned(request.subjectId(), userId)
            .orElseThrow(() -> ApiException.notFound("Subject"));
    ZoneId zone = ai.currentZone(tz);
    LocalDate today = LocalDate.now(clock.withZone(zone));
    LocalDate exam = request.examDate();
    if (!exam.isAfter(today)) {
      throw ApiException.invalidField("examDate", "must be after today");
    }
    if (ChronoUnit.DAYS.between(today, exam) > properties.maxDays()) {
      throw ApiException.invalidField(
          "examDate", "must be at most " + properties.maxDays() + " days away");
    }
    List<String> topics = MaterialText.normalizeTopics(request.topics());
    if (topics.isEmpty()) {
      throw ApiException.invalidField("topics", "choose at least one topic");
    }
    if (repo.countPlans(userId) >= properties.maxPlansPerUser()) {
      throw new ApiException(ErrorCode.STUDY_PLAN_LIMIT_REACHED, "Study plan limit reached");
    }
    int minutes =
        request
            .hoursPerDay()
            .multiply(BigDecimal.valueOf(60))
            .setScale(0, RoundingMode.HALF_UP)
            .intValue();
    minutes -= minutes % StudyPlanScheduler.STEP;
    int mask = 0;
    for (int d : request.weekdays()) {
      mask |= 1 << (d - 1);
    }

    List<LocalDate> days = new ArrayList<>();
    for (LocalDate d = today; d.isBefore(exam); d = d.plusDays(1)) {
      if ((mask & (1 << (d.getDayOfWeek().getValue() - 1))) != 0) {
        days.add(d);
      }
    }
    if (request.useSemester() && !days.isEmpty()) {
      Set<LocalDate> busy =
          new HashSet<>(
              repo.otherExamDays(userId, subject.getId(), today, exam.minusDays(1), zone.getId()));
      List<LocalDate> free = days.stream().filter(d -> !busy.contains(d)).toList();
      // Pular as outras provas não pode deixar o plano sem nenhum dia.
      if (!free.isEmpty()) {
        days = free;
      }
    }

    LocalTime dayStart = request.dayStart() == null ? DEFAULT_DAY_START : request.dayStart();
    Map<LocalDate, LocalTime> starts = new HashMap<>();
    if (version == PlanVersion.FULL) {
      Map<Integer, LocalTime> lastClass =
          request.useSchedule() ? repo.lastClassEnd(userId) : Map.of();
      for (LocalDate d : days) {
        LocalTime start = dayStart;
        LocalTime end = lastClass.get(d.getDayOfWeek().getValue());
        if (end != null) {
          LocalTime after = end.plusMinutes(AFTER_CLASS_MINUTES);
          // Depois da meia-noite: o dia fica sem horário (o bloco continua no dia).
          start = after.isBefore(end) ? LocalTime.MAX : (after.isAfter(start) ? after : start);
        }
        starts.put(d, start);
      }
    }

    Map<String, Boolean> weakByKey = new HashMap<>();
    if (version == PlanVersion.FULL) {
      for (SubjectTopic t : quiz.topicsOfSubject(userId, subject.getId(), 200)) {
        weakByKey.put(MaterialText.key(t.topic()), t.weak());
      }
    }
    List<Boolean> weak =
        topics.stream()
            .map(t -> weakByKey.getOrDefault(MaterialText.key(t), Boolean.FALSE))
            .toList();

    // Ensaio sem IA: sem tempo ou dia, recusa ANTES de cobrar.
    List<TopicWeight> rehearsal = new ArrayList<>();
    for (int i = 0; i < topics.size(); i++) {
      rehearsal.add(new TopicWeight(topics.get(i), StudyPlanTask.DEFAULT_WEIGHT, weak.get(i)));
    }
    List<Block> trial = schedule(version, days, minutes, rehearsal, starts);
    if (trial.size() > properties.maxItems()) {
      throw new ApiException(
          ErrorCode.STUDY_PLAN_NO_TIME, "Plan too long; choose fewer days or topics");
    }

    StudyPlanTask task = new StudyPlanTask(version, topics, weak, costOf(version));
    Generated<Ordering> result =
        ai.generate(task, task.material(), aiProperties.maxInputChars(), tz);
    List<Block> blocks;
    try {
      blocks = schedule(version, days, minutes, result.value().topics(), starts);
      if (blocks.size() > properties.maxItems()) {
        throw new ApiException(
            ErrorCode.STUDY_PLAN_NO_TIME, "Plan too long; choose fewer days or topics");
      }
      Instant now = clock.instant();
      PlanRow row =
          new PlanRow(
              UUID.randomUUID(),
              subject.getId(),
              title(subject.getName()),
              version,
              today,
              exam,
              minutes,
              mask,
              version == PlanVersion.FULL ? dayStart : null,
              version == PlanVersion.FULL && request.useSchedule(),
              request.useSemester(),
              now,
              now);
      repo.insert(userId, row, blocks.stream().map(StudyPlanService::itemOf).toList());
      return view(row, repo.items(row.id()), result.usage());
    } catch (RuntimeException ex) {
      // A IA respondeu, mas o plano não foi salvo: devolve a cobrança.
      quota.refundConfirmed(result.usageId(), userId, "PLAN_NOT_SAVED", 0, 0, 0);
      throw ex;
    }
  }

  private static List<Block> schedule(
      PlanVersion version,
      List<LocalDate> days,
      int minutes,
      List<TopicWeight> topics,
      Map<LocalDate, LocalTime> starts) {
    try {
      return StudyPlanScheduler.build(
          new StudyPlanScheduler.Input(version, days, minutes, topics, starts));
    } catch (NoTimeException ex) {
      throw new ApiException(
          ErrorCode.STUDY_PLAN_NO_TIME, "Not enough days or time before the exam for the topics");
    }
  }

  // ---------------------------------------------------------------------------
  // Ler, editar, apagar
  // ---------------------------------------------------------------------------

  @Transactional(readOnly = true)
  public List<PlanSummary> list() {
    UUID userId = ai.requireVisible();
    return repo.list(userId).stream()
        .map(
            s ->
                new PlanSummary(
                    s.plan().id(),
                    s.plan().subjectId(),
                    s.plan().title(),
                    s.plan().version(),
                    s.plan().examDate(),
                    s.itemCount(),
                    s.tasksCreated(),
                    s.plan().createdAt()))
        .toList();
  }

  @Transactional(readOnly = true)
  public PlanView get(UUID id) {
    UUID userId = ai.requireVisible();
    PlanRow plan = find(id, userId);
    return view(plan, repo.items(plan.id()), null);
  }

  /**
   * Edição do plano: a lista inteira de blocos. Dia entre o início do plano e a prova; bloco com
   * {@code id} já existente mantém a tarefa ligada. Sem IA, sem cota.
   */
  @Transactional
  public PlanView updateItems(UUID id, UpdateItemsRequest request) {
    UUID userId = ai.requireVisible();
    PlanRow plan = find(id, userId);
    requireEditable(plan);
    if (request.items().size() > properties.maxItems()) {
      throw ApiException.invalidField(
          "items", "must have at most " + properties.maxItems() + " items");
    }
    Map<UUID, ItemRow> old = new HashMap<>();
    repo.items(plan.id()).forEach(i -> old.put(i.id(), i));
    Map<LocalDate, Integer> positions = new HashMap<>();
    Set<UUID> seen = new HashSet<>();
    List<ItemRow> rows = new ArrayList<>();
    for (int i = 0; i < request.items().size(); i++) {
      ItemInput in = request.items().get(i);
      if (in.day().isBefore(plan.startDate()) || in.day().isAfter(plan.examDate())) {
        throw ApiException.invalidField(
            "items[" + i + "].day", "must be between the plan start and the exam");
      }
      String topic = MaterialText.normalizeTopic(in.topic());
      if (topic.isEmpty()) {
        throw ApiException.invalidField("items[" + i + "].topic", "must not be blank");
      }
      ItemRow previous = in.id() == null || !seen.add(in.id()) ? null : old.get(in.id());
      int position = positions.merge(in.day(), 1, Integer::sum);
      rows.add(
          new ItemRow(
              previous == null ? UUID.randomUUID() : previous.id(),
              in.day(),
              position,
              in.kind(),
              topic,
              in.minutes(),
              in.startTime(),
              previous != null && previous.weak(),
              previous == null ? null : previous.taskId()));
    }
    rows.sort(
        (a, b) ->
            a.day().equals(b.day())
                ? Integer.compare(a.position(), b.position())
                : a.day().compareTo(b.day()));
    repo.replaceItems(plan.id(), userId, rows, clock.instant());
    return view(find(id, userId), repo.items(plan.id()), null);
  }

  @Transactional
  public void delete(UUID id) {
    UUID userId = ai.requireVisible();
    if (repo.delete(id, userId) == 0) {
      throw ApiException.notFound("Study plan");
    }
  }

  // ---------------------------------------------------------------------------
  // Tarefas na The Stack (só com confirmação)
  // ---------------------------------------------------------------------------

  /**
   * "Criar tarefas": uma tarefa por bloco escolhido (título vindo da tela, já traduzido), com prazo
   * no fim do dia do bloco (dia inteiro, no fuso do usuário) e a matéria do plano. Bloco que já tem
   * tarefa é pulado. Mais que {@code maxTasksPerRequest} = 400. Tudo ou nada.
   */
  @Transactional
  public CreateTasksResponse createTasks(UUID id, CreateTasksRequest request, String tz) {
    UUID userId = ai.requireVisible();
    PlanRow plan = find(id, userId);
    requireEditable(plan);
    if (request.items().size() > properties.maxTasksPerRequest()) {
      throw ApiException.invalidField(
          "items", "must have at most " + properties.maxTasksPerRequest() + " items");
    }
    ZoneId zone = ai.currentZone(tz);
    Map<UUID, ItemRow> items = new LinkedHashMap<>();
    repo.items(plan.id()).forEach(i -> items.put(i.id(), i));
    UUID subjectId =
        plan.subjectId() != null && subjects.existsOwned(plan.subjectId(), userId)
            ? plan.subjectId()
            : null;
    int created = 0;
    int skipped = 0;
    Set<UUID> done = new HashSet<>();
    Map<UUID, UUID> links = new LinkedHashMap<>();
    for (TaskInput in : request.items()) {
      ItemRow item = items.get(in.itemId());
      if (item == null) {
        throw ApiException.notFound("Study plan item");
      }
      if (item.taskId() != null || !done.add(item.id())) {
        skipped++;
        continue;
      }
      Instant due = item.day().atTime(23, 59, 59).atZone(zone).toInstant();
      UUID taskId =
          tasks
              .create(
                  new TaskRequest(
                      in.title().strip(),
                      null,
                      subjectId,
                      item.kind() == ItemKind.STUDY ? Type.READING : Type.OTHER,
                      item.weak() ? Priority.HIGH : Priority.MEDIUM,
                      Status.TODO,
                      due,
                      true))
              .id();
      links.put(item.id(), taskId);
      created++;
    }
    // As tarefas entram pelo JPA: grava antes de ligar os blocos por SQL (chave estrangeira).
    entityManager.flush();
    links.forEach((itemId, taskId) -> repo.linkTask(itemId, plan.id(), taskId));
    return new CreateTasksResponse(
        created, skipped, view(find(id, userId), repo.items(plan.id()), null));
  }

  // ---------------------------------------------------------------------------
  // Apoio
  // ---------------------------------------------------------------------------

  /**
   * Versão liberada pelo plano (nível do catálogo, Fase 22) ou pelo convite da IA (teste antes das
   * assinaturas).
   */
  private boolean allowed(PlanVersion version, Ready ready) {
    if (ready.invited()) {
      return true;
    }
    StudyPlanLevel level = entitlements.studyPlanLevel(ready.plan());
    return version == PlanVersion.SIMPLE
        ? level != StudyPlanLevel.NONE
        : level == StudyPlanLevel.FULL;
  }

  /** Plano feito num plano maior: depois de cair, fica só leitura (ver, exportar, apagar). */
  private void requireEditable(PlanRow plan) {
    if (!allowed(plan.version(), ai.currentReady())) {
      throw new ApiException(
          ErrorCode.PLAN_LIMIT_READ_ONLY, "This study plan is read-only on your current plan");
    }
  }

  private PlanRow find(UUID id, UUID userId) {
    return repo.find(id, userId).orElseThrow(() -> ApiException.notFound("Study plan"));
  }

  private static String title(String subjectName) {
    String t = subjectName == null ? "" : subjectName.strip();
    return t.length() > 120 ? t.substring(0, 120) : t;
  }

  private static ItemRow itemOf(Block b) {
    return new ItemRow(
        UUID.randomUUID(),
        b.day(),
        b.position(),
        b.kind(),
        b.topic(),
        b.minutes(),
        b.startTime(),
        b.weak(),
        null);
  }

  private static PlanView view(PlanRow p, List<ItemRow> items, UsageAfter usage) {
    Map<LocalDate, List<ItemView>> byDay = new LinkedHashMap<>();
    for (ItemRow i : items) {
      byDay
          .computeIfAbsent(i.day(), k -> new ArrayList<>())
          .add(
              new ItemView(
                  i.id(), i.kind(), i.topic(), i.minutes(), i.startTime(), i.weak(), i.taskId()));
    }
    List<DayView> days = new ArrayList<>();
    byDay.forEach(
        (day, list) ->
            days.add(new DayView(day, list.stream().mapToInt(ItemView::minutes).sum(), list)));
    List<Integer> weekdays = new ArrayList<>();
    for (int d = 1; d <= 7; d++) {
      if ((p.weekdays() & (1 << (d - 1))) != 0) {
        weekdays.add(d);
      }
    }
    return new PlanView(
        p.id(),
        p.subjectId(),
        p.title(),
        p.version(),
        p.startDate(),
        p.examDate(),
        p.minutesPerDay(),
        weekdays,
        p.dayStart(),
        p.usedSchedule(),
        p.usedSemester(),
        p.createdAt(),
        p.updatedAt(),
        days,
        usage);
  }
}
