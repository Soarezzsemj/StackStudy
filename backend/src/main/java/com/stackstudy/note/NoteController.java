package com.stackstudy.note;

import com.stackstudy.common.web.PageResponse;
import com.stackstudy.note.dto.NoteDtos.NoteRef;
import com.stackstudy.note.dto.NoteDtos.NoteRequest;
import com.stackstudy.note.dto.NoteDtos.NoteResponse;
import com.stackstudy.note.dto.NoteDtos.NoteSummary;
import com.stackstudy.note.dto.NoteDtos.NotesConfig;
import com.stackstudy.note.dto.NoteDtos.TagCount;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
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

@RestController
@RequestMapping("/api/notes")
@Tag(name = "Notes")
public class NoteController {

  static final int MAX_PAGE_SIZE = 200;

  private final NoteService service;
  private final NoteExportService export;

  public NoteController(NoteService service, NoteExportService export) {
    this.service = service;
    this.export = export;
  }

  @GetMapping("/config")
  @Operation(summary = "Limits and feature flags (attachments and AI are off by default)")
  public NotesConfig config() {
    return service.config();
  }

  @GetMapping
  @Operation(
      summary = "List notes without the body (filter by subject, tag or text)",
      description =
          "With q: Portuguese full-text search, title matches first, with a highlighted snippet.")
  public PageResponse<NoteSummary> list(
      @RequestParam(required = false) UUID subjectId,
      @Parameter(description = "true: only notes without a subject") @RequestParam(required = false)
          Boolean withoutSubject,
      @RequestParam(required = false) @Size(max = 50) String tag,
      @RequestParam(required = false) @Size(max = 100) String q,
      @RequestParam(defaultValue = "0") @Min(0) int page,
      @RequestParam(defaultValue = "50") @Min(1) @Max(MAX_PAGE_SIZE) int size) {
    return service.list(subjectId, withoutSubject, tag, q, page, size);
  }

  @GetMapping("/titles")
  @Operation(summary = "Note titles for [[ autocomplete (up to 10)")
  public List<NoteRef> titles(@RequestParam(required = false) @Size(max = 200) String q) {
    return service.titles(q);
  }

  @GetMapping("/tags")
  @Operation(summary = "Tags in use, with counts")
  public List<TagCount> tags() {
    return service.tags();
  }

  @PostMapping
  @ResponseStatus(HttpStatus.CREATED)
  @Operation(summary = "Create a note (tags and [[links]] come from the text)")
  public NoteResponse create(@Valid @RequestBody NoteRequest request) {
    return service.create(request);
  }

  @GetMapping("/{id}")
  @Operation(summary = "Get a note with its body, tags and links")
  public NoteResponse get(@PathVariable UUID id) {
    return service.get(id);
  }

  @PutMapping("/{id}")
  @Operation(
      summary = "Save a note",
      description = "version must be the one that was loaded; a stale one answers 409.")
  public NoteResponse update(@PathVariable UUID id, @Valid @RequestBody NoteRequest request) {
    return service.update(id, request);
  }

  @DeleteMapping("/{id}")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  @Operation(summary = "Delete a note")
  public void delete(@PathVariable UUID id) {
    service.delete(id);
  }

  @GetMapping("/{id}/backlinks")
  @Operation(summary = "Notes that link to this one")
  public List<NoteRef> backlinks(@PathVariable UUID id) {
    return service.backlinks(id);
  }

  @GetMapping("/{id}/export")
  @Operation(summary = "Download one note as Markdown (.md)")
  public ResponseEntity<String> exportOne(@PathVariable UUID id) {
    NoteExportService.MarkdownFile file = export.markdown(id);
    return ResponseEntity.ok()
        .header(
            HttpHeaders.CONTENT_DISPOSITION,
            ContentDisposition.attachment()
                .filename(file.fileName(), StandardCharsets.UTF_8)
                .build()
                .toString())
        .contentType(new MediaType("text", "markdown", StandardCharsets.UTF_8))
        .body(file.content());
  }

  @GetMapping("/export")
  @Operation(summary = "Download all notes as a .zip (one .md per note, a folder per subject)")
  public void exportAll(HttpServletResponse response) throws IOException {
    export.checkZipLimit();
    String name = "stackstudy-cadernos-" + LocalDate.now(ZoneOffset.UTC) + ".zip";
    response.setContentType("application/zip");
    response.setHeader(
        HttpHeaders.CONTENT_DISPOSITION,
        ContentDisposition.attachment().filename(name).build().toString());
    response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
    export.zip(response.getOutputStream());
    response.flushBuffer();
  }
}
