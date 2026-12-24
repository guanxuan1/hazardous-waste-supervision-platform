package cn.waste.regulation.interfaces.controller;

import cn.waste.contracts.api.Result;
import cn.waste.regulation.application.command.ExecuteAction;
import cn.waste.regulation.application.AccountSessions;
import cn.waste.regulation.domain.AccessPolicy;
import cn.waste.regulation.application.query.ReadRegistry;
import cn.waste.regulation.interfaces.dto.ActionRequest;
import cn.waste.regulation.interfaces.dto.StateResponse;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1")
public class RegistryController {
    private final ReadRegistry query;
    private final ExecuteAction command;
    private final String instance;
    private final AccountSessions sessions;
    private final StateResponse preview;

    public RegistryController(ReadRegistry query, ExecuteAction command, String instance, AccountSessions sessions) {
        this.sessions = sessions;
        this.preview = StateResponse.from(query.preview(), null);
        this.query = query;
        this.command = command;
        this.instance = instance;
    }

    @GetMapping("/health")
    public Result<Map<String,String>> health() {
        return Result.success(Map.of("app", "waste-supervision", "instance", instance));
    }

    @GetMapping("/state")
    public Result<StateResponse> state(@CookieValue(value=AccountController.COOKIE, required=false) String token) {
        var actor = sessions.find(token);
        return Result.success(actor == null ? preview : StateResponse.from(query.state(), actor));
    }

    @GetMapping("/models/forecast")
    public Result<Map<String,Object>> forecast(
            @CookieValue(value=AccountController.COOKIE, required=false) String token) {
        return Result.success(query.forecast(sessions.find(token)));
    }

    @GetMapping("/models/dispatch")
    public Result<Map<String,Object>> dispatch(
            @CookieValue(value=AccountController.COOKIE, required=false) String token,
            @RequestParam(required=false) List<String> ids,
            @RequestParam(defaultValue="") String plate,
            @RequestParam(defaultValue="false") boolean manual,
            @RequestParam(defaultValue="false") String ordered,
            @RequestParam(defaultValue="") String weights) {
        return Result.success(query.optimize(sessions.find(token), ids == null ? List.of() : ids,
                Map.of("plate", plate, "ordered", ordered, "weights", weights, "manual", manual)));
    }

    @GetMapping("/trace")
    public Result<Map<String,Object>> trace(
            @CookieValue(value=AccountController.COOKIE, required=false) String token,
            @RequestParam(defaultValue="") String ref) {
        return Result.success(query.trace(sessions.find(token), ref));
    }

    @PostMapping(value="/action", consumes=MediaType.APPLICATION_JSON_VALUE)
    public Result<StateResponse> act(@RequestBody ActionRequest request,
                                     @CookieValue(value=AccountController.COOKIE, required=false) String token) {
        var actor = sessions.require(token);
        var registry = command.execute(request.operation(), actor);
        if ("users".equals(request.key())) sessions.refreshPlatformLogins();
        var current = sessions.find(token);
        return Result.success(current == null ? preview : StateResponse.from(registry, current));
    }

    @GetMapping("/file/{id}")
    public ResponseEntity<byte[]> file(@PathVariable String id,
            @CookieValue(value=AccountController.COOKIE, required=false) String token) {
        AccessPolicy.requireFile(query.state(), sessions.require(token), id);
        var file = query.download(id);
        String disposition = ContentDisposition.attachment().filename(file.name(), StandardCharsets.UTF_8).build().toString();
        return ResponseEntity.ok().header(HttpHeaders.CONTENT_DISPOSITION, disposition)
                .contentType(MediaType.parseMediaType(file.mime())).contentLength(file.content().length)
                .body(file.content());
    }
}
