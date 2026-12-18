package cn.waste.bootstrap;

import cn.waste.contracts.api.Result;
import cn.waste.regulation.domain.RuleViolation;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.HttpMediaTypeNotSupportedException;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

@RestControllerAdvice
final class HttpErrors {
    private static final Logger log = LoggerFactory.getLogger(HttpErrors.class);

    @ExceptionHandler(RuleViolation.class)
    ResponseEntity<Result<Void>> business(RuleViolation ex) {
        String code = switch (ex.status()) {
            case 401 -> "UNAUTHENTICATED";
            case 429 -> "RATE_LIMITED";
            case 403 -> "ACCESS_DENIED";
            case 404 -> "NOT_FOUND";
            case 409 -> "CONFLICT";
            case 413 -> "PAYLOAD_TOO_LARGE";
            default -> "INVALID_INPUT";
        };
        return ResponseEntity.status(ex.status()).body(Result.failure(code, ex.getMessage()));
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    ResponseEntity<Result<Void>> malformed() {
        return ResponseEntity.badRequest().body(Result.failure("INVALID_INPUT", "请核对提交字段和数值格式"));
    }

    @ExceptionHandler(HttpMediaTypeNotSupportedException.class)
    ResponseEntity<Result<Void>> unsupported() {
        return ResponseEntity.status(415).body(Result.failure("UNSUPPORTED_FORMAT", "请提交 JSON 格式"));
    }

    @ExceptionHandler(HttpRequestMethodNotSupportedException.class)
    ResponseEntity<Result<Void>> method() {
        return ResponseEntity.status(405).body(Result.failure("METHOD_NOT_ALLOWED", "请求方法不正确"));
    }

    @ExceptionHandler(Exception.class)
    ResponseEntity<Result<Void>> unexpected(Exception ex) {
        log.error("Local application error: {}", ex.getClass().getSimpleName());
        return ResponseEntity.internalServerError().body(Result.failure("INTERNAL_ERROR", "本机数据操作未完成，请刷新后重试"));
    }
}
