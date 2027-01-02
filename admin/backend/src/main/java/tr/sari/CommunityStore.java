package tr.sari;

import java.sql.*;
import java.util.*;

final class CommunityStore implements AutoCloseable {
    record Player(String id, String name, String username, String city, int balance,
                  int level, boolean suspended, int revision) {}
    record Ticket(int id, String playerId, String playerName, String category, String subject, String message,
                  List<String> replies, boolean closed, int revision) {}
    record Edit(String id, Integer level, Boolean suspended, Integer revision) {}
    record Action(Integer id, String action, String text, Integer revision) {}

    private final Connection db;

    CommunityStore(String url) throws SQLException {
        db = Database.open(url);
    }

    synchronized List<Player> players() throws SQLException {
        var rows = new ArrayList<Player>();
        try (var query = db.createStatement(); var r = query.executeQuery("SELECT p.id,p.name,p.username,c.name,p.balance,p.lvl,p.suspended,p.revision FROM players p JOIN cities c ON p.city_id=c.id ORDER BY p.id")) {
            while (r.next()) rows.add(new Player(r.getString(1),r.getString(2),r.getString(3),r.getString(4),
                    r.getInt(5),r.getInt(6),r.getBoolean(7),r.getInt(8)));
        }
        return rows;
    }

    static void validate(Edit edit) {
        if (edit == null || edit.id() == null || edit.suspended() == null || edit.revision() == null ||
                edit.level() == null || edit.level() < 1 || edit.level() > 100)
            throw new IllegalArgumentException("Oyuncu, durum, sürüm ve 1–100 arası seviye gerekli.");
    }

    synchronized List<Player> edit(Edit edit) throws SQLException {
        validate(edit);
        try (var query = db.prepareStatement(
                "UPDATE players SET lvl=?, suspended=?, revision=revision+1 WHERE id=? AND revision=?")) {
            query.setInt(1,edit.level());
            query.setBoolean(2,edit.suspended());
            query.setString(3,edit.id());
            query.setInt(4,edit.revision());
            if (query.executeUpdate() != 1) {
                if (players().stream().noneMatch(p -> p.id().equals(edit.id()))) throw new NoSuchElementException();
                throw new IllegalStateException("Oyuncu değişti. Listeyi yenileyin.");
            }
        }
        return players();
    }

    synchronized List<Ticket> tickets() throws SQLException {
        var rows = new LinkedHashMap<Integer,Ticket>();
        try (var query = db.createStatement(); var r = query.executeQuery("""
                SELECT t.id, t.player_id, p.name, t.subject, t.message, t.closed, t.revision, r.body, c.name
                FROM tickets t JOIN ticket_categories c ON t.category_id=c.id JOIN players p ON p.id=t.player_id LEFT JOIN replies r ON t.id=r.ticket_id
                ORDER BY t.id, r.id
                """)) {
            while (r.next()) {
                int id = r.getInt(1);
                if (!rows.containsKey(id)) rows.put(id,new Ticket(id,r.getString(2),r.getString(3),r.getString(9),
                        r.getString(4),r.getString(5),new ArrayList<>(),r.getBoolean(6),r.getInt(7)));
                if (r.getString(8) != null) rows.get(id).replies().add(r.getString(8));
            }
        }
        return List.copyOf(rows.values());
    }

    static boolean nextState(boolean closed, String action, String text) {
        if ("reply".equals(action)) {
            if (closed) throw new IllegalStateException("Kapalı talep yanıtlanamaz.");
            if (text == null || text.isBlank() || text.strip().length() > 1000)
                throw new IllegalArgumentException("Yanıt 1–1000 karakter olmalı.");
            return false;
        }
        if ("close".equals(action) && !closed) return true;
        if ("reopen".equals(action) && closed) return false;
        throw new IllegalStateException("Talep durumu bu işleme uygun değil.");
    }

    synchronized List<Ticket> act(Action action) throws SQLException {
        if (action == null || action.id() == null || action.revision() == null || action.action() == null)
            throw new IllegalArgumentException("Talep, işlem ve sürüm gerekli.");
        var current = tickets().stream().filter(t -> t.id() == action.id()).findFirst().orElseThrow();
        boolean closed = nextState(current.closed(),action.action(),action.text());
        db.setAutoCommit(false);
        try (var update = db.prepareStatement(
                "UPDATE tickets SET closed=?, revision=revision+1 WHERE id=? AND revision=?")) {
            update.setBoolean(1,closed);
            update.setInt(2,action.id());
            update.setInt(3,action.revision());
            if (update.executeUpdate() != 1) throw new IllegalStateException("Talep değişti. Listeyi yenileyin.");
            if ("reply".equals(action.action())) {
                try (var insert = db.prepareStatement("INSERT INTO replies(ticket_id,body) VALUES (?,?)")) {
                    insert.setInt(1,action.id());
                    insert.setString(2,action.text().strip());
                    insert.executeUpdate();
                }
            }
            db.commit();
        } catch (SQLException | RuntimeException e) {
            db.rollback();
            throw e;
        } finally {
            db.setAutoCommit(true);
        }
        return tickets();
    }

    public void close() throws SQLException { db.close(); }
}
