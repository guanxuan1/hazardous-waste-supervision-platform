package cn.waste.regulation.interfaces.controller;

import cn.waste.contracts.api.Result;
import cn.waste.regulation.application.AccountSessions;
import cn.waste.regulation.application.RegistrationService;
import cn.waste.regulation.domain.model.Actor;

import java.util.List;
import java.util.Map;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.*;

import static cn.waste.regulation.domain.Values.text;

@RestController
@RequestMapping("/api/v1/account")
public record RegistrationController(RegistrationService service, AccountSessions sessions) {
    public record Decision(String id, int revision, String decision, String note, boolean checked) {}

    @GetMapping("/zones")
    public Result<List<String>> zones() { return Result.success(service.zones()); }

    @PostMapping(value="/sms", consumes=MediaType.APPLICATION_JSON_VALUE)
    public Result<Map<String,Object>> sms(@RequestBody Map<String,Object> fields) {
        return Result.success(service.simulate(fields));
    }

    @PostMapping(value="/register", consumes=MediaType.APPLICATION_JSON_VALUE)
    public Result<Map<String,Object>> register(@RequestBody Map<String,Object> fields) {
        return Result.success(service.apply(fields, false));
    }

    @PostMapping(value="/recover", consumes=MediaType.APPLICATION_JSON_VALUE)
    public Result<Map<String,Object>> recover(@RequestBody Map<String,Object> fields) {
        return Result.success(service.apply(fields, true));
    }

    @PostMapping(value="/progress", consumes=MediaType.APPLICATION_JSON_VALUE)
    public Result<Map<String,Object>> progress(@RequestBody Map<String,Object> fields) {
        return Result.success(sessions.attempt("applicant-" + text(fields.get("id")), () -> service.progress(fields)));
    }

    @GetMapping(value="/registration-file/{id}/{key}", produces=MediaType.APPLICATION_OCTET_STREAM_VALUE)
    public org.springframework.http.ResponseEntity<byte[]> attachment(@RequestAttribute(AccountController.ACTOR) Actor actor,
            @PathVariable String id, @PathVariable String key) {
        return org.springframework.http.ResponseEntity.ok().cacheControl(org.springframework.http.CacheControl.noStore())
                .header("Content-Disposition","attachment").body(service.attachment(actor,id,key));
    }

    @GetMapping("/registrations")
    public Result<List<Map<String,Object>>> pending(@RequestAttribute(AccountController.ACTOR) Actor actor) {
        return Result.success(service.pending(actor));
    }

    @PostMapping(value="/review", consumes=MediaType.APPLICATION_JSON_VALUE)
    public Result<Map<String,Object>> review(@RequestAttribute(AccountController.ACTOR) Actor actor,
                                             @RequestBody Decision request) {
        return Result.success(service.review(actor, request.id(), request.revision(),
                request.decision(), request.note(), request.checked()));
    }
}
