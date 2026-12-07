package com.stackstudy.notification;

import com.stackstudy.notification.dto.NotificationDtos.Changed;
import com.stackstudy.notification.dto.NotificationDtos.NotificationPage;
import com.stackstudy.notification.dto.NotificationDtos.Preferences;
import com.stackstudy.notification.dto.NotificationDtos.ReadyRequest;
import com.stackstudy.notification.dto.NotificationDtos.UnreadCount;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** Sino de avisos (Fase 29). Tudo do usuário logado; aviso de outro usuário = 404. */
@RestController
@RequestMapping("/api/notifications")
@Tag(name = "Notifications")
public class NotificationController {

  private final NotificationService service;

  public NotificationController(NotificationService service) {
    this.service = service;
  }

  @GetMapping
  @Operation(summary = "List my notifications (newest first); applies the 30-day retention")
  public NotificationPage list(
      @RequestParam(defaultValue = "false") boolean unread,
      @RequestParam(defaultValue = "0") int page,
      @RequestParam(defaultValue = "20") int size) {
    return service.list(unread, page, size);
  }

  @GetMapping("/unread-count")
  @Operation(summary = "Number of unread notifications")
  public UnreadCount unreadCount() {
    return new UnreadCount(service.unreadCount());
  }

  @PostMapping("/{id}/read")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  @Operation(summary = "Mark one notification as read")
  public void read(@PathVariable UUID id) {
    service.markRead(id);
  }

  @PostMapping("/read-all")
  @Operation(summary = "Mark all notifications as read")
  public Changed readAll() {
    return service.markAllRead();
  }

  @PostMapping("/clear")
  @Operation(summary = "Clear all notifications (soft delete; can be undone for 30 seconds)")
  public Changed clear() {
    return service.clearAll();
  }

  @PostMapping("/undo-clear")
  @Operation(summary = "Restore the notifications cleared in the last 30 seconds")
  public Changed undoClear() {
    return service.undoClear();
  }

  @PostMapping("/sync")
  @Operation(summary = "Create the 'due soon' notices lazily (one per task and local day)")
  public Changed sync(@RequestParam(required = false) String tz) {
    return service.sync(tz);
  }

  @PostMapping("/ready")
  @Operation(summary = "An AI generation finished while the person was on another screen")
  public Changed ready(@Valid @RequestBody ReadyRequest request) {
    return service.ready(request);
  }

  @GetMapping("/preferences")
  @Operation(summary = "Which notice types are on")
  public Preferences preferences() {
    return service.preferences();
  }

  @PutMapping("/preferences")
  @Operation(summary = "Turn notice types on or off")
  public Preferences savePreferences(@Valid @RequestBody Preferences preferences) {
    return service.savePreferences(preferences);
  }
}
