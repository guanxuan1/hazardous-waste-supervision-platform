package cn.waste.regulation.interfaces.controller;

import cn.waste.contracts.api.Result;
import cn.waste.regulation.application.command.ExecuteAction;
import cn.waste.regulation.application.AccountSessions;
import cn.waste.regulation.domain.AccessPolicy;
import cn.waste.regulation.domain.model.Actor;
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

    public RegistryController(ReadRegistry query, ExecuteAction command, String instance, AccountSessions sessions) {
        this.sessions = sessions;
        this.query = query;
        this.command = command;
        this.instance = instance;
    }

    @GetMapping("/health")
    public Result<Map<String,String>> health() {
        return Result.success(Map.of("app", "waste-supervision", "instance", instance));
    }

    @GetMapping("/state")
    public Result<StateResponse> state(@RequestAttribute(AccountController.ACTOR) Actor actor,
                                       @CookieValue(AccountController.COOKIE) String token,
                                       @RequestParam(name="d1", defaultValue="false") boolean d1) {
        var dispatch = sessions.dispatch(token, actor);
        return Result.success(StateResponse.from(query.state(actor), actor, dispatch, command.demoPc(), sessions.mobileDriver(actor, dispatch), d1));
    }

    @GetMapping("/models/forecast")
    public Result<Map<String,Object>> forecast(@RequestAttribute(AccountController.ACTOR) Actor actor) {
        return Result.success(query.forecast(actor));
    }

    @GetMapping("/models/dispatch")
    public Result<Map<String,Object>> dispatch(
            @RequestAttribute(AccountController.ACTOR) Actor actor,
            @CookieValue(AccountController.COOKIE) String token,
            @RequestParam(required=false) List<String> ids,
            @RequestParam(defaultValue="") String plate,
            @RequestParam(defaultValue="false") boolean manual,
            @RequestParam(defaultValue="false") String ordered,
            @RequestParam(defaultValue="") String weights) {
        return Result.success(query.optimize(actor, sessions.dispatch(token, actor), ids == null ? List.of() : ids,
                Map.of("plate", plate, "ordered", ordered, "weights", weights, "manual", manual)));
    }

    @GetMapping("/trace")
    public Result<Map<String,Object>> trace(
            @RequestAttribute(AccountController.ACTOR) Actor actor,
            @RequestParam(defaultValue="") String ref) {
        return Result.success(query.trace(actor, ref));
    }

    @PostMapping(value="/action", consumes=MediaType.APPLICATION_JSON_VALUE)
    public Result<StateResponse> act(@RequestAttribute(AccountController.ACTOR) Actor actor,
                                     @CookieValue(AccountController.COOKIE) String token,
                                     @RequestParam(name="d1", defaultValue="false") boolean d1,
                                     @RequestBody ActionRequest request) {
        var dispatch = sessions.dispatch(token, actor);
        var registry = command.execute(request.operation(), actor, dispatch);
        if ("users".equals(request.key())) sessions.refreshPlatformLogins();
        var current = sessions.require(token);
        return Result.success(StateResponse.from(registry, current, dispatch, command.demoPc(), sessions.mobileDriver(current, dispatch), d1));
    }

    @PostMapping(value="/driver/qualification", consumes=MediaType.APPLICATION_JSON_VALUE)
    public Result<StateResponse> submitQualification(@RequestAttribute(AccountController.ACTOR) Actor actor,
            @CookieValue(AccountController.COOKIE) String token, @RequestBody ActionRequest request) {
        cn.waste.regulation.domain.Values.require("people".equals(request.key())
                && "submitDriverQualification".equals(request.action()),"仅用于驾驶员资质送审");
        return act(actor,token,true,request);
    }

    @GetMapping("/driver/qualification/{personId}/{applicationId}")
    public ResponseEntity<Result<Map<String,Object>>> reviewMaterials(@RequestAttribute(AccountController.ACTOR) Actor actor,
            @PathVariable String personId, @PathVariable String applicationId) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(Result.success(query.qualification(actor,personId,applicationId)));
    }

    @GetMapping("/file/{id}")
    public ResponseEntity<byte[]> file(@PathVariable String id, @RequestAttribute(AccountController.ACTOR) Actor actor) {
        AccessPolicy.requireFile(query.state(), actor, id);
        var file = query.download(id);
        String disposition = ContentDisposition.attachment().filename(file.name(), StandardCharsets.UTF_8).build().toString();
        return ResponseEntity.ok().header(HttpHeaders.CONTENT_DISPOSITION, disposition)
                .contentType(MediaType.parseMediaType(file.mime())).contentLength(file.content().length)
                .body(file.content());
    }
}
