package cn.waste.contracts.api;

/** Shared wire contract without a framework dependency. */
public record Result<T>(String code, String message, T data) {
    public static <T> Result<T> success(T data) {
        return new Result<>("0", "success", data);
    }

    public static Result<Void> failure(String code, String message) {
        return new Result<>(code, message, null);
    }
}
