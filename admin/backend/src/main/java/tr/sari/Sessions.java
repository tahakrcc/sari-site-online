package tr.sari;

import java.net.HttpCookie;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.*;

final class Sessions {
    record Login(String username, String password) {}
    static final int SECONDS = 1800;
    private final Map<String, Long> active = new HashMap<>();
    private final byte[] password;
    private final boolean secure;

    Sessions(String secret, boolean secure) {
        if (secure && (secret == null || secret.strip().length() < 16))
            throw new IllegalArgumentException("Test ortamında PANEL_PASSWORD en az 16 karakter olmalı.");
        this.secure = secure;
        password = Objects.requireNonNullElse(secret, "demo").getBytes(StandardCharsets.UTF_8);
    }

    synchronized String login(Login form, long now) {
        if (form == null || !"demo".equals(form.username()) || form.password() == null ||
                !MessageDigest.isEqual(password, form.password().getBytes(StandardCharsets.UTF_8))) return null;
        active.values().removeIf(end -> end <= now);
        if (active.size() >= 500) throw new IllegalStateException("Oturum sınırına ulaşıldı.");
        String id = UUID.randomUUID().toString();
        active.put(id, now + SECONDS * 1000L);
        return id;
    }

    String token(String header) {
        if (header != null) for (String entry : header.split(";")) {
            if (entry.strip().startsWith("panelSession=")) {
                try { return HttpCookie.parse(entry.strip()).getFirst().getValue(); }
                catch (IllegalArgumentException ignored) { return null; }
            }
        }
        return null;
    }

    synchronized long expiry(String token, long now) {
        long end = active.getOrDefault(token, 0L);
        if (end > now) return end;
        active.remove(token);
        return 0;
    }

    synchronized void logout(String token) { active.remove(token); }

    String cookie(String token) {
        return "panelSession=" + (token == null ? "" : token) + "; Path=/; SameSite=Strict; HttpOnly; Max-Age="
                + (token == null ? 0 : SECONDS) + (secure ? "; Secure" : "");
    }
}
