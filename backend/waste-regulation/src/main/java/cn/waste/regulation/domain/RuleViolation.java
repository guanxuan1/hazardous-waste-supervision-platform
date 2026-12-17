package cn.waste.regulation.domain;

public final class RuleViolation extends RuntimeException {
    private final int status;

    public RuleViolation(int status, String message) {
        super(message);
        this.status = status;
    }

    public int status() {
        return status;
    }
}
