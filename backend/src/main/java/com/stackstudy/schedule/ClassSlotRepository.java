package com.stackstudy.schedule;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

/** Toda busca filtra por {@code userId}: horário de outro usuário parece não existir. */
public interface ClassSlotRepository extends JpaRepository<ClassSlot, UUID> {

  Optional<ClassSlot> findByIdAndUserIdAndSubjectId(UUID id, UUID userId, UUID subjectId);

  List<ClassSlot> findAllByUserIdAndSubjectIdOrderByWeekdayAscStartTimeAsc(
      UUID userId, UUID subjectId);

  long countByUserId(UUID userId);

  /**
   * [aula, nome da matéria, cor, início do semestre, fim do semestre] de um semestre do usuário, na
   * ordem da grade.
   */
  @Query(
      """
      select c, s.name, s.color, se.startDate, se.endDate from ClassSlot c
      join Subject s on s.id = c.subjectId
      join Semester se on se.id = s.semesterId
      where c.userId = :userId and se.userId = :userId and se.id = :semesterId
      order by c.weekday, c.startTime, c.endTime, s.name
      """)
  List<Object[]> findSemesterRows(
      @Param("userId") UUID userId, @Param("semesterId") UUID semesterId);

  /** O mesmo, para o semestre atual (uma consulta só: usada pelo Cockpit e pelo "hoje"). */
  @Query(
      """
      select c, s.name, s.color, se.startDate, se.endDate from ClassSlot c
      join Subject s on s.id = c.subjectId
      join Semester se on se.id = s.semesterId
      where c.userId = :userId and se.userId = :userId and se.current = true
      order by c.weekday, c.startTime, c.endTime, s.name
      """)
  List<Object[]> findCurrentSemesterRows(@Param("userId") UUID userId);
}
