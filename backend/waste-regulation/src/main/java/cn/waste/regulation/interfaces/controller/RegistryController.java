package cn.waste.regulation.interfaces.controller;

import cn.waste.contracts.api.Result;
import cn.waste.regulation.application.command.ExecuteAction;
import cn.waste.regulation.application.query.ReadRegistry;
import cn.waste.regulation.interfaces.dto.ActionRequest;
import cn.waste.regulation.interfaces.dto.StateResponse;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1")
public class RegistryController {
    private final ReadRegistry query;
    private final ExecuteAction command;
    private final String instance;

    public RegistryController(ReadRegistry query, ExecuteAction command, String instance) {
        this.query = query;
        this.command = command;
        this.instance = instance;
    }

    @GetMapping("/health")
    public Result<Map<String,String>> health() {
        return Result.success(Map.of("app", "waste-supervision", "instance", instance));
    }

    @GetMapping("/state")
    public Result<StateResponse> state() {
        return Result.success(StateResponse.from(query.state()));
    }

    @PostMapping(value="/action", consumes=MediaType.APPLICATION_JSON_VALUE)
    public Result<StateResponse> act(@RequestBody ActionRequest request) {
        return Result.success(StateResponse.from(command.execute(request.operation())));
    }

    @GetMapping("/file/{id}")
    public ResponseEntity<byte[]> file(@PathVariable String id) {
        var file = query.download(id);
        String disposition = ContentDisposition.attachment().filename(file.name(), StandardCharsets.UTF_8).build().toString();
        return ResponseEntity.ok().header(HttpHeaders.CONTENT_DISPOSITION, disposition)
                .contentType(MediaType.parseMediaType(file.mime())).contentLength(file.content().length)
                .body(file.content());
    }
}
