package com.stackstudy.studyplan;

import com.stackstudy.quiz.dto.QuizDtos.SubjectTopic;
import com.stackstudy.studyplan.dto.StudyPlanDtos.CreatePlanRequest;
import com.stackstudy.studyplan.dto.StudyPlanDtos.CreateTasksRequest;
import com.stackstudy.studyplan.dto.StudyPlanDtos.CreateTasksResponse;
import com.stackstudy.studyplan.dto.StudyPlanDtos.PlanSummary;
import com.stackstudy.studyplan.dto.StudyPlanDtos.PlanView;
import com.stackstudy.studyplan.dto.StudyPlanDtos.StudyPlanConfig;
import com.stackstudy.studyplan.dto.StudyPlanDtos.UpdateItemsRequest;
import io.swagger.v3.oas.annotations.Operation;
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
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * Plano de estudo (Fase 20). Só {@code POST /} usa a IA (e a cota); o resto é leitura e edição.
 * Como o resto de {@code /api/ai/**}: 404 com a IA desligada para o usuário.
 */
@RestController
@RequestMapping("/api/ai/study-plans")
@Tag(name = "AI study plans")
public class StudyPlanController {

  private final StudyPlanService service;

  public StudyPlanController(StudyPlanService service) {
    this.service = service;
  }

  @GetMapping("/config")
  @Operation(summary = "Versions available to the user, costs and limits")
  public StudyPlanConfig config() {
    return service.config();
  }

  @GetMapping("/topics")
  @Operation(summary = "Topics already seen in the subject's saved questions, with accuracy")
  public List<SubjectTopic> topics(@RequestParam UUID subjectId) {
    return service.topics(subjectId);
  }

  @PostMapping
  @ResponseStatus(HttpStatus.CREATED)
  @Operation(
      summary = "Generate a study plan (simple or full; charges the version's cost)",
      description = "AI only orders and weighs topics; the server computes every date.")
  public PlanView create(
      @Valid @RequestBody CreatePlanRequest request, @RequestParam(required = false) String tz) {
    return service.create(request, tz);
  }

  @GetMapping
  @Operation(summary = "The user's study plans (newest first)")
  public List<PlanSummary> list() {
    return service.list();
  }

  @GetMapping("/{id}")
  @Operation(summary = "One study plan, by day")
  public PlanView get(@PathVariable UUID id) {
    return service.get(id);
  }

  @PutMapping("/{id}/items")
  @Operation(summary = "Replace the plan's blocks (edit; no AI)")
  public PlanView updateItems(
      @PathVariable UUID id, @Valid @RequestBody UpdateItemsRequest request) {
    return service.updateItems(id, request);
  }

  @DeleteMapping("/{id}")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  @Operation(summary = "Delete a study plan (tasks already created stay in The Stack)")
  public void delete(@PathVariable UUID id) {
    service.delete(id);
  }

  @PostMapping("/{id}/tasks")
  @ResponseStatus(HttpStatus.CREATED)
  @Operation(summary = "Create The Stack tasks for the confirmed blocks (limit per request)")
  public CreateTasksResponse createTasks(
      @PathVariable UUID id,
      @Valid @RequestBody CreateTasksRequest request,
      @RequestParam(required = false) String tz) {
    return service.createTasks(id, request, tz);
  }
}
