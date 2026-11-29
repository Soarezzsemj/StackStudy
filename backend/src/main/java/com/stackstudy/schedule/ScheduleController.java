package com.stackstudy.schedule;

import com.stackstudy.schedule.dto.ScheduleDtos.ScheduleResponse;
import com.stackstudy.schedule.dto.ScheduleDtos.SlotView;
import com.stackstudy.schedule.dto.ScheduleDtos.SlotsResult;
import com.stackstudy.schedule.dto.ScheduleDtos.TodayResponse;
import com.stackstudy.schedule.dto.SlotGroupRequest;
import com.stackstudy.schedule.dto.SlotUpdateRequest;
import com.stackstudy.schedule.dto.SlotsReplaceRequest;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@Tag(name = "Schedule")
public class ScheduleController {

  private final ScheduleService service;

  public ScheduleController(ScheduleService service) {
    this.service = service;
  }

  @GetMapping("/api/schedule")
  @Operation(
      summary = "Weekly class schedule of a semester (default: current), grouped by weekday",
      description = "Includes overlapping pairs (conflicts) and subjects without any slot.")
  public ScheduleResponse week(@RequestParam(required = false) UUID semesterId) {
    return service.week(semesterId);
  }

  @GetMapping("/api/schedule/today")
  @Operation(
      summary = "Class in progress, the rest of today and the next class, in the user's zone")
  public TodayResponse today(
      @Parameter(description = "IANA time zone, e.g. America/Sao_Paulo")
          @RequestParam(required = false)
          String tz) {
    return service.today(tz);
  }

  @GetMapping("/api/subjects/{subjectId}/slots")
  @Operation(summary = "Class slots of a subject")
  public List<SlotView> list(@PathVariable UUID subjectId) {
    return service.listForSubject(subjectId);
  }

  @PostMapping("/api/subjects/{subjectId}/slots")
  @ResponseStatus(HttpStatus.CREATED)
  @Operation(
      summary = "Add the same times on several weekdays (one slot per day)",
      description = "Overlaps do not block: they come back in conflicts.")
  public SlotsResult add(
      @PathVariable UUID subjectId, @Valid @RequestBody SlotGroupRequest request) {
    return service.add(subjectId, request);
  }

  @PutMapping("/api/subjects/{subjectId}/slots")
  @Operation(summary = "Replace all class slots of a subject (empty list removes them)")
  public SlotsResult replace(
      @PathVariable UUID subjectId, @Valid @RequestBody SlotsReplaceRequest request) {
    return service.replace(subjectId, request.groups());
  }

  @PutMapping("/api/subjects/{subjectId}/slots/{slotId}")
  @Operation(summary = "Edit one class slot")
  public SlotsResult update(
      @PathVariable UUID subjectId,
      @PathVariable UUID slotId,
      @Valid @RequestBody SlotUpdateRequest request) {
    return service.update(subjectId, slotId, request);
  }

  @DeleteMapping("/api/subjects/{subjectId}/slots/{slotId}")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  @Operation(summary = "Delete one class slot")
  public void delete(@PathVariable UUID subjectId, @PathVariable UUID slotId) {
    service.delete(subjectId, slotId);
  }
}
