package tr.sari;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.sql.*;
import java.util.*;

final class CampaignStore implements AutoCloseable {
    private final Connection db;
    private final ObjectMapper json;

    CampaignStore(String url, ObjectMapper json) throws SQLException {
        this.json = json;
        db = DriverManager.getConnection(url);
        try (var statement = db.createStatement()) {
            statement.execute("CREATE TABLE IF NOT EXISTS campaigns (id BIGINT PRIMARY KEY, body CLOB NOT NULL)");
            statement.execute("CREATE SEQUENCE IF NOT EXISTS campaign_id START WITH 1");
        }
    }

    synchronized List<Campaign> list() throws Exception {
        List<Campaign> rows = new ArrayList<>();
        try (var statement = db.createStatement();
             var result = statement.executeQuery("SELECT body FROM campaigns ORDER BY id DESC")) {
            while (result.next()) rows.add(json.readValue(result.getString(1), Campaign.class));
        }
        return rows;
    }

    private Campaign current(Long id, int revision) throws Exception {
        if (id == null) throw new IllegalArgumentException("Kimlik gerekli.");
        try (var query = db.prepareStatement("SELECT body FROM campaigns WHERE id=?")) {
            query.setLong(1,id);
            try (var result = query.executeQuery()) {
                if (!result.next()) throw new NoSuchElementException();
                var found = json.readValue(result.getString(1), Campaign.class);
                if (found.revision() != revision)
                    throw new IllegalStateException("Kayıt değişti. Listeyi yenileyin.");
                return found;
            }
        }
    }

    private Campaign write(Campaign row) throws Exception {
        try (var query = db.prepareStatement("MERGE INTO campaigns (id,body) KEY(id) VALUES (?,?)")) {
            query.setLong(1,row.id());
            query.setString(2,json.writeValueAsString(row));
            query.executeUpdate();
            return row;
        }
    }

    synchronized Campaign save(Campaign draft) throws Exception {
        Rules.validate(draft);
        if (draft.id() == null) {
            if (draft.revision() != 0) throw new IllegalArgumentException("İlk sürüm 0 olmalı.");
            try (var query = db.createStatement();
                 var key = query.executeQuery("SELECT NEXT VALUE FOR campaign_id")) {
                key.next();
                return write(draft.withState(key.getLong(1), "draft", 0));
            }
        }
        var old = current(draft.id(), draft.revision());
        if (!"draft".equals(old.status())) throw new IllegalStateException("Yalnız taslak düzenlenebilir.");
        return write(draft.withState(old.id(), "draft", old.revision()+1));
    }

    synchronized List<Campaign> overlaps(Campaign draft) throws Exception {
        Rules.validate(draft);
        return list().stream().filter(row -> Rules.conflicts(draft,row)).toList();
    }

    synchronized Campaign change(Long id, int revision, String action) throws Exception {
        var row = current(id, revision);
        var next = Rules.transition(row.status(), action);
        if ("published".equals(next) && !overlaps(row).isEmpty())
            throw new IllegalStateException("Aynı araç ve tarih için yayında bir kampanya var.");
        return write(row.withState(row.id(), next, revision+1));
    }

    public synchronized void close() throws SQLException {
        db.close();
    }
}
