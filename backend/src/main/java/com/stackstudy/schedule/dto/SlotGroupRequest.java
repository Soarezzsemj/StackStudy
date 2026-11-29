package com.stackstudy.schedule.dto;

import com.stackstudy.schedule.ScheduleRules;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.util.List;

/**
 * Os mesmos horários em vários dias: vira um registro por dia.
 *
 * @param weekdays 1 = segunda ... 7 = domingo (repetidos contam uma vez)
 * @param startTime "HH:mm", a partir de 06:00
 * @param endTime "HH:mm", depois do início e até 23:59
 * @param room opcional, texto puro (até 40)
 */
public record SlotGroupRequest(
    @NotEmpty @Size(max = 7) List<@NotNull @Min(1) @Max(7) Integer> weekdays,
    @NotNull @Pattern(regexp = ScheduleRules.TIME_PATTERN, message = "must be HH:mm")
        String startTime,
    @NotNull @Pattern(regexp = ScheduleRules.TIME_PATTERN, message = "must be HH:mm")
        String endTime,
    @Size(max = ScheduleRules.ROOM_MAX) String room) {}
