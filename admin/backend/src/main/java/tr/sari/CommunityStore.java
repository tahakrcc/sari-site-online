package tr.sari;

import java.sql.*;
import java.util.*;

final class CommunityStore implements AutoCloseable {
    record Player(String id, String name, String username, String city, int balance,
                  int level, boolean suspended, int revision) {}
    record Ticket(int id, String playerId, String playerName, String subject, String message,
                  List<String> replies, boolean closed, int revision) {}
    record Edit(String id, Integer level, Boolean suspended, Integer revision) {}
    record Action(Integer id, String action, String text, Integer revision) {}

    private final Connection db;

    CommunityStore(String url) throws SQLException {
        db = DriverManager.getConnection(url);
        try (var sql = db.createStatement()) {
            sql.execute("""
                CREATE TABLE IF NOT EXISTS players (id VARCHAR PRIMARY KEY, name VARCHAR,
                username VARCHAR, city VARCHAR, balance INT, lvl INT, suspended BOOLEAN, revision INT)
                """);
            sql.execute("""
                CREATE TABLE IF NOT EXISTS tickets (id INT PRIMARY KEY, player_id VARCHAR REFERENCES players(id),
                subject VARCHAR, message VARCHAR, closed BOOLEAN, revision INT)
                """);
            sql.execute("""
                CREATE TABLE IF NOT EXISTS replies (id BIGINT GENERATED ALWAYS AS IDENTITY,
                ticket_id INT REFERENCES tickets(id), body VARCHAR(1000))
                """);
            sql.executeUpdate("""
                INSERT INTO players SELECT * FROM (VALUES
                ('demo-0','Deniz','demo0','Ankara',600000,1,false,0),
                ('demo-1','Ege','demo1','Malatya',300000,1,false,0))
                WHERE NOT EXISTS (SELECT 1 FROM players)
                """);
            sql.executeUpdate("""
                INSERT INTO tickets SELECT * FROM (VALUES
                (1,'demo-0','Garaj görünümü','Aldığım araç garajda görünmüyor.',false,0),
                (2,'demo-1','İlan süresi','İlanın süresini nereden görebilirim?',false,0))
                WHERE NOT EXISTS (SELECT 1 FROM tickets)
                """);
        }
    }

    synchronized List<Player> players() throws SQLException {
        var rows = new ArrayList<Player>();
        try (var query = db.createStatement(); var r = query.executeQuery("SELECT * FROM players ORDER BY id")) {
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
                SELECT t.id, t.player_id, p.name, t.subject, t.message, t.closed, t.revision, r.body
                FROM tickets t JOIN players p ON p.id=t.player_id LEFT JOIN replies r ON t.id=r.ticket_id
                ORDER BY t.id, r.id
                """)) {
            while (r.next()) {
                int id = r.getInt(1);
                if (!rows.containsKey(id)) rows.put(id,new Ticket(id,r.getString(2),r.getString(3),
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
