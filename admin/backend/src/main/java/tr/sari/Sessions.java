package tr.sari;

import java.net.HttpCookie;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.*;
import java.sql.*;
import static tr.sari.Database.*;

final class Sessions implements AutoCloseable {
    record Login(String username, String password) {}
    static final int SECONDS = 1800;
    private final Connection db;
    private final byte[] password;
    private final boolean secure;

    Sessions(String url,String secret, boolean secure) throws SQLException {
        if (secure && (secret == null || secret.strip().length() < 16))
            throw new IllegalArgumentException("Test ortamında PANEL_PASSWORD en az 16 karakter olmalı.");
        this.secure = secure;
        db = DriverManager.getConnection(url);
        password = Objects.requireNonNullElse(secret, "demo").getBytes(StandardCharsets.UTF_8);
    }

    synchronized String login(Login form,long now) throws SQLException {
        if(form==null || form.username()==null || form.password()==null) return null;
        byte[] expected = switch(form.username()) {
            case "demo" -> password;
            case "mod","destek" -> secure ? null : form.username().getBytes(StandardCharsets.UTF_8);
            default -> null;
        };
        if(expected==null || !MessageDigest.isEqual(expected,form.password().getBytes(StandardCharsets.UTF_8))) return null;
        update(db,"DELETE FROM sessions WHERE expires_at<=?",now);
        if(rows(db,"SELECT token FROM sessions LIMIT 1 OFFSET 999").size()>0) throw new IllegalStateException("Oturum sınırı.");
        String token=UUID.randomUUID().toString();
        update(db,"INSERT INTO sessions VALUES(?,?,?)",token,form.username(),now+SECONDS*1000L);
        return token;
    }

    synchronized Access access(String token,long now) throws SQLException {
        if(token==null) return null;
        var grants=rows(db,"""
            SELECT s.username,u.display_name,r.label,p.id,s.expires_at
            FROM sessions s JOIN users u ON s.username=u.username
            JOIN user_roles ur ON ur.username=u.username JOIN roles r ON r.id=ur.role_id
            JOIN role_permissions rp ON rp.role_id=r.id JOIN permissions p ON p.id=rp.permission_id
            WHERE token=? AND expires_at>? ORDER BY r.id,p.id
            """,token,now);
        if(grants.isEmpty()) return null;
        var first=grants.getFirst();
        var rights=new TreeSet<String>();
        for(var row:grants) rights.add((String)row.get("id"));
        return new Access((String)first.get("username"),(String)first.get("display_name"),
            (String)first.get("label"),rights,(long)first.get("expires_at"));
    }

    record Assignment(String username,String role) {}

    synchronized List<Map<String,Object>> accounts() throws SQLException {
        return rows(db,"""
            SELECT u.username,r.id AS role,r.label FROM user_roles ur JOIN users u ON ur.username=u.username
            JOIN roles r ON r.id=ur.role_id ORDER BY u.username
            """);
    }

    synchronized Object assign(Access actor, Assignment change) throws SQLException {
        if (change==null || !("mod".equals(change.username()) || "destek".equals(change.username()))
                || !("support".equals(change.role()) || "moderator".equals(change.role())))
            throw new IllegalArgumentException("Yalnızca destek ve moderatör görevleri değiştirilebilir.");
        db.setAutoCommit(false);
        try {
            if(update(db,"UPDATE user_roles SET role_id=? WHERE username=? AND role_id<>?",
                    change.role(),change.username(),change.role())!=1) throw new IllegalStateException("Rol değişmedi.");
            update(db,"DELETE FROM sessions WHERE username=?",change.username());
            audit(actor,"Rol · "+change.username()+" → "+change.role());
            db.commit();
        } catch(SQLException | RuntimeException e) {
            db.rollback();
            throw e;
        } finally { db.setAutoCommit(true); }
        return accounts();
    }

    synchronized void audit(Access user,String operation) throws SQLException {
        update(db,"INSERT INTO audit_logs(username,operation) VALUES(?,?)",user.username(),operation);
    }

    synchronized List<Map<String,Object>> history() throws SQLException {
        return rows(db,"SELECT id, username, operation, CAST(created_at AS VARCHAR) AS logged FROM audit_logs ORDER BY id DESC LIMIT 100");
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

    synchronized void logout(String token) throws SQLException {
        update(db,"DELETE FROM sessions WHERE token=?",token);
    }

    public void close() throws SQLException { db.close(); }

    String cookie(String token) {
        return "panelSession=" + (token == null ? "" : token) + "; Path=/; SameSite=Strict; HttpOnly; Max-Age="
                + (token == null ? 0 : SECONDS) + (secure ? "; Secure" : "");
    }
}
