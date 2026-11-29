package com.stackstudy.schedule;

import com.stackstudy.common.error.ApiException;
import com.stackstudy.common.error.ErrorCode;
import com.stackstudy.common.security.CurrentUser;
import com.stackstudy.schedule.ScheduleRules.Entry;
import com.stackstudy.schedule.dto.ScheduleDtos.Day;
import com.stackstudy.schedule.dto.ScheduleDtos.ScheduleResponse;
import com.stackstudy.schedule.dto.ScheduleDtos.SemesterInfo;
import com.stackstudy.schedule.dto.ScheduleDtos.SlotConflict;
import com.stackstudy.schedule.dto.ScheduleDtos.SlotView;
import com.stackstudy.schedule.dto.ScheduleDtos.SlotsResult;
import com.stackstudy.schedule.dto.ScheduleDtos.SubjectRef;
import com.stackstudy.schedule.dto.ScheduleDtos.TodayResponse;
import com.stackstudy.schedule.dto.SlotGroupRequest;
import com.stackstudy.schedule.dto.SlotUpdateRequest;
import com.stackstudy.session.DeepWorkStatsService;
import com.stackstudy.subject.Semester;
import com.stackstudy.subject.SemesterRepository;
import com.stackstudy.subject.Subject;
import com.stackstudy.subject.SubjectRepository;
import java.time.Clock;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.IntStream;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Horários (Fase 16): grade semanal por semestre, escrita por matéria e o "hoje" no fuso do
 * usuário. Conflitos nunca bloqueiam: voltam na resposta para a tela avisar.
 */
@Service
public class ScheduleService {

  private final ClassSlotRepository slots;
  private final SubjectRepository subjects;
  private final SemesterRepository semesters;
  private final CurrentUser currentUser;
  private final Clock clock;

  public ScheduleService(
      ClassSlotRepository slots,
      SubjectRepository subjects,
      SemesterRepository semesters,
      CurrentUser currentUser,
      Clock clock) {
    this.slots = slots;
    this.subjects = subjects;
    this.semesters = semesters;
    this.currentUser = currentUser;
    this.clock = clock;
  }

  // ---------------------------------------------------------------------------
  // Leitura
  // ---------------------------------------------------------------------------

  /** Semana do semestre pedido (de outro usuário = 404) ou do atual. */
  @Transactional(readOnly = true)
  public ScheduleResponse week(UUID semesterId) {
    UUID userId = currentUser.id();
    Optional<Semester> semester =
        semesterId != null
            ? Optional.of(
                semesters
                    .findByIdAndUserId(semesterId, userId)
                    .orElseThrow(() -> ApiException.notFound("Semester")))
            : semesters.findByUserIdAndCurrentTrue(userId);
    if (semester.isEmpty()) {
      return new ScheduleResponse(null, byDay(List.of()), List.of(), List.of());
    }
    Semester s = semester.get();
    List<Entry> entries = entries(slots.findSemesterRows(userId, s.getId()));
    Set<UUID> withSlots = new HashSet<>();
    entries.forEach(e -> withSlots.add(e.subjectId()));
    List<SubjectRef> unscheduled =
        subjects.findAllBySemesterIdOrderByCreatedAtAscIdAsc(s.getId()).stream()
            .filter(sub -> !withSlots.contains(sub.getId()))
            .map(sub -> new SubjectRef(sub.getId(), sub.getName(), sub.getColor()))
            .toList();
    return new ScheduleResponse(
        new SemesterInfo(s.getId(), s.getName(), s.getStartDate(), s.getEndDate()),
        byDay(entries),
        ScheduleRules.conflicts(entries, null).stream().map(SlotConflict::from).toList(),
        unscheduled);
  }

  @Transactional(readOnly = true)
  public List<SlotView> listForSubject(UUID subjectId) {
    Subject subject = findSubject(subjectId);
    return slots
        .findAllByUserIdAndSubjectIdOrderByWeekdayAscStartTimeAsc(currentUser.id(), subjectId)
        .stream()
        .map(c -> SlotView.from(toEntry(c, subject.getName(), subject.getColor())))
        .toList();
  }

  /** "Hoje" pela API: valida o fuso (nome IANA). */
  @Transactional(readOnly = true)
  public TodayResponse today(String tz) {
    return todayFor(currentUser.id(), DeepWorkStatsService.parseZone(tz));
  }

  /** "Hoje" do semestre atual numa consulta só (o Cockpit usa também). */
  @Transactional(readOnly = true)
  public TodayResponse todayFor(UUID userId, ZoneId zone) {
    List<Object[]> rows = slots.findCurrentSemesterRows(userId);
    List<Entry> entries = entries(rows);
    LocalDate start = rows.isEmpty() ? null : (LocalDate) rows.get(0)[3];
    LocalDate end = rows.isEmpty() ? null : (LocalDate) rows.get(0)[4];
    ScheduleRules.Today t = ScheduleRules.today(entries, start, end, clock.instant(), zone);
    return new TodayResponse(
        zone.getId(),
        t.date(),
        t.weekday(),
        ScheduleRules.format(t.now()),
        entries.size(),
        t.todaySlots().stream().map(SlotView::from).toList(),
        SlotView.from(t.current()),
        t.currentEndsAt(),
        t.remaining().stream().map(SlotView::from).toList(),
        SlotView.from(t.next()),
        t.nextDate(),
        t.nextStartsAt());
  }

  // ---------------------------------------------------------------------------
  // Escrita (sempre por matéria do usuário)
  // ---------------------------------------------------------------------------

  /** Cria um horário por dia da lista. */
  @Transactional
  public SlotsResult add(UUID subjectId, SlotGroupRequest request) {
    Subject subject = findSubject(subjectId);
    List<Planned> planned = plan(List.of(request));
    UUID userId = currentUser.id();
    long existing =
        slots.findAllByUserIdAndSubjectIdOrderByWeekdayAscStartTimeAsc(userId, subjectId).size();
    checkLimits(userId, existing + planned.size(), planned.size());
    return save(subject, planned);
  }

  /** Troca todos os horários da matéria (lista vazia apaga). */
  @Transactional
  public SlotsResult replace(UUID subjectId, List<SlotGroupRequest> groups) {
    return replaceFor(findSubject(subjectId), groups);
  }

  /**
   * Usado também pelo cadastro da matéria (mesma transação): a matéria já foi validada como do
   * usuário pelo chamador.
   */
  @Transactional
  public SlotsResult replaceFor(Subject subject, List<SlotGroupRequest> groups) {
    List<Planned> planned = plan(groups);
    UUID userId = currentUser.id();
    List<ClassSlot> old =
        slots.findAllByUserIdAndSubjectIdOrderByWeekdayAscStartTimeAsc(userId, subject.getId());
    checkLimits(userId, planned.size(), planned.size() - old.size());
    slots.deleteAll(old);
    slots.flush();
    return save(subject, planned);
  }

  @Transactional
  public SlotsResult update(UUID subjectId, UUID slotId, SlotUpdateRequest request) {
    Subject subject = findSubject(subjectId);
    ClassSlot slot = findSlot(subjectId, slotId);
    LocalTime start = ScheduleRules.parseTime(request.startTime());
    LocalTime end = ScheduleRules.parseTime(request.endTime());
    ScheduleRules.validateTimes(start, end);
    slot.update(request.weekday(), start, end, ScheduleRules.cleanRoom(request.room()));
    slots.saveAndFlush(slot);
    return result(subject, List.of(slot));
  }

  @Transactional
  public void delete(UUID subjectId, UUID slotId) {
    findSubject(subjectId);
    slots.delete(findSlot(subjectId, slotId));
  }

  // ---------------------------------------------------------------------------

  /** Horário já validado, ainda sem gravar. */
  private record Planned(int weekday, LocalTime start, LocalTime end, String room) {}

  private static List<Planned> plan(List<SlotGroupRequest> groups) {
    List<Planned> out = new ArrayList<>();
    for (SlotGroupRequest g : groups) {
      LocalTime start = ScheduleRules.parseTime(g.startTime());
      LocalTime end = ScheduleRules.parseTime(g.endTime());
      ScheduleRules.validateTimes(start, end);
      String room = ScheduleRules.cleanRoom(g.room());
      for (int weekday : new LinkedHashSet<>(g.weekdays())) {
        out.add(new Planned(weekday, start, end, room));
      }
    }
    return out;
  }

  /**
   * @param subjectTotal quantos a matéria terá depois da escrita
   * @param userDelta quantos o usuário ganha (pode ser negativo)
   */
  private void checkLimits(UUID userId, long subjectTotal, long userDelta) {
    if (subjectTotal > ScheduleRules.MAX_PER_SUBJECT) {
      throw new ApiException(
          ErrorCode.SLOT_LIMIT_REACHED,
          "A subject can have at most " + ScheduleRules.MAX_PER_SUBJECT + " class slots");
    }
    if (userDelta > 0 && slots.countByUserId(userId) + userDelta > ScheduleRules.MAX_PER_USER) {
      throw new ApiException(
          ErrorCode.SLOT_LIMIT_REACHED,
          "A user can have at most " + ScheduleRules.MAX_PER_USER + " class slots");
    }
  }

  private SlotsResult save(Subject subject, List<Planned> planned) {
    List<ClassSlot> created = new ArrayList<>();
    for (Planned p : planned) {
      ClassSlot slot = new ClassSlot(currentUser.id(), subject.getId());
      slot.update(p.weekday(), p.start(), p.end(), p.room());
      created.add(slot);
    }
    slots.saveAllAndFlush(created);
    return result(subject, created);
  }

  /** As aulas gravadas e os conflitos delas com o resto do mesmo semestre. */
  private SlotsResult result(Subject subject, List<ClassSlot> written) {
    Set<UUID> ids = new HashSet<>();
    written.forEach(c -> ids.add(c.getId()));
    List<Entry> semester =
        entries(slots.findSemesterRows(currentUser.id(), subject.getSemesterId()));
    List<SlotView> views =
        written.stream()
            .map(c -> SlotView.from(toEntry(c, subject.getName(), subject.getColor())))
            .toList();
    return new SlotsResult(
        views, ScheduleRules.conflicts(semester, ids).stream().map(SlotConflict::from).toList());
  }

  private Subject findSubject(UUID subjectId) {
    return subjects
        .findOwned(subjectId, currentUser.id())
        .orElseThrow(() -> ApiException.notFound("Subject"));
  }

  private ClassSlot findSlot(UUID subjectId, UUID slotId) {
    return slots
        .findByIdAndUserIdAndSubjectId(slotId, currentUser.id(), subjectId)
        .orElseThrow(() -> ApiException.notFound("Class slot"));
  }

  private static List<Entry> entries(List<Object[]> rows) {
    return rows.stream().map(r -> toEntry((ClassSlot) r[0], (String) r[1], (String) r[2])).toList();
  }

  private static Entry toEntry(ClassSlot c, String subjectName, String color) {
    return new Entry(
        c.getId(),
        c.getSubjectId(),
        subjectName,
        color,
        c.getWeekday(),
        c.getStartTime(),
        c.getEndTime(),
        c.getRoom());
  }

  private static List<Day> byDay(List<Entry> entries) {
    return IntStream.rangeClosed(1, 7)
        .mapToObj(
            d ->
                new Day(
                    d, entries.stream().filter(e -> e.weekday() == d).map(SlotView::from).toList()))
        .toList();
  }
}
