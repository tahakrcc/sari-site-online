package tr.sari;

import static tr.sari.Database.*;
import java.sql.*;
import java.util.*;

final class CampaignStore implements AutoCloseable {
    private final Connection db;
    CampaignStore(String url) throws SQLException {
        db = DriverManager.getConnection(url);
    }

    synchronized List<Campaign> list() throws SQLException {
        var result = new ArrayList<Campaign>();
        try (var q = db.createStatement(); var r = q.executeQuery("SELECT * FROM campaigns ORDER BY id DESC")) {
            while (r.next()) {
                var ids = rows(db,"SELECT vehicle_id FROM campaign_vehicles WHERE campaign_id=? ORDER BY position_no",r.getLong(1))
                        .stream().map(v -> (String)v.get("vehicle_id")).toList();
                result.add(new Campaign(r.getLong(1),r.getString(2),r.getLong(3),r.getLong(4),
                        r.getInt(5),ids,r.getString(6),r.getInt(7)));
            }
        }
        return result;
    }

    private Campaign current(Long id, int revision) throws SQLException {
        if (id == null) throw new IllegalArgumentException("Kimlik gerekli.");
        var found = list().stream().filter(c -> c.id().equals(id)).findFirst().orElseThrow();
        if (found.revision() != revision) throw new IllegalStateException("Kayıt değişti. Listeyi yenileyin.");
        return found;
    }

    private Campaign write(Campaign row) throws SQLException {
        db.setAutoCommit(false);
        try {
            update(db,"MERGE INTO campaigns KEY(id) VALUES (?,?,?,?,?,?,?)",
                row.id(),row.name(),row.startsAt(),row.endsAt(),row.priority(),row.status(),row.revision());
            update(db,"DELETE FROM campaign_vehicles WHERE campaign_id=?", row.id());
            int i=0;
            for(String id: row.candidateIds()) {
                update(db,"INSERT INTO vehicles(id) SELECT ? WHERE NOT EXISTS(SELECT 1 FROM vehicles WHERE id=?)",id,id);
                update(db,"INSERT INTO campaign_vehicles VALUES(?,?,?)",row.id(),id,i++);
            }
            db.commit();
            return row;
        } catch(SQLException | RuntimeException e) {
            db.rollback();
            throw e;
        } finally { db.setAutoCommit(true); }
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
