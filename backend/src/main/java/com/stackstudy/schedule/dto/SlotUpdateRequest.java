package com.stackstudy.schedule.dto;

import com.stackstudy.schedule.ScheduleRules;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/** Edita uma aula (um dia só). Mesmas regras de {@link SlotGroupRequest}. */
public record SlotUpdateRequest(
    @NotNull @Min(1) @Max(7) Integer weekday,
    @NotNull @Pattern(regexp = ScheduleRules.TIME_PATTERN, message = "must be HH:mm")
        String startTime,
    @NotNull @Pattern(regexp = ScheduleRules.TIME_PATTERN, message = "must be HH:mm")
        String endTime,
    @Size(max = ScheduleRules.ROOM_MAX) String room) {}
