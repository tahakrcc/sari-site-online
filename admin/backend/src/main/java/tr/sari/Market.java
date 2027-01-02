package tr.sari;

import java.sql.*;
import java.util.*;
import static tr.sari.Database.*;

final class Market implements AutoCloseable {
    private final Connection db;
    record Listing(String vehicle, Integer price) {}
    record Offer(Long listing, String buyer, Integer amount) {}
    record Sale(Long offer) {}
    record Note(String module,String value) {}
    static final Set<String> MODULES=Set.of("tk-chests","tk-collectibles","battle-pass","release-features",
            "listings/generate","listings/emergency","auctions","announcements","broadcast","mobile-release");

    Market(String url) throws SQLException { db=DriverManager.getConnection(url); }

    static String note(Note n) {
        if(n==null || n.module()==null || !MODULES.contains(n.module()) || n.value()==null ||
                n.value().isBlank() || n.value().length()>120) throw new IllegalArgumentException("Geçerli bir modül ve 1–120 karakter gerekli.");
        return n.module()+": "+n.value().strip();
    }

    static void price(Integer amount) {
        if(amount==null || amount<1 || amount>100000000) throw new IllegalArgumentException("Tutar 1–100.000.000 arasında olmalı.");
    }

    static void validate(Offer offer) {
        if(offer==null || offer.listing()==null || offer.listing()<1 || offer.buyer()==null || offer.buyer().isBlank())
            throw new IllegalArgumentException("İlan ve alıcı gerekli.");
        price(offer.amount());
    }

    static void validate(Listing listing) {
        if(listing==null || listing.vehicle()==null || !listing.vehicle().matches("[a-zA-Z0-9_-]{1,64}"))
            throw new IllegalArgumentException("Araç kimliği gerekli.");
        price(listing.price());
    }

    synchronized Map<String,Object> snapshot() throws SQLException {
        return Map.of("vehicles",rows(db,"""
              SELECT v.id, b.name AS brand, m.name AS model, p.name AS owner
              FROM vehicles v JOIN vehicle_models m ON v.model_id=m.id
              JOIN vehicle_brands b ON b.id=m.brand_id JOIN players p ON v.owner_id=p.id ORDER BY v.id
              """),
              "listings",rows(db,"SELECT * FROM listings ORDER BY id DESC"),
              "offers",rows(db,"SELECT * FROM offers ORDER BY id DESC"),
              "transactions",rows(db,"""
                SELECT t.id,l.vehicle_id,l.seller,o.buyer,o.amount FROM transactions t
                JOIN offers o ON t.offer_id=o.id JOIN listings l ON o.listing_id=l.id ORDER BY t.id DESC
                """),
              "players",rows(db,"SELECT id,name FROM players ORDER BY id"));
    }

    synchronized Object list(Listing l) throws SQLException {
        validate(l);
        if(update(db,"""
                INSERT INTO listings(vehicle_id,seller,price)
                SELECT id,owner_id,? FROM vehicles WHERE id=? AND owner_id IS NOT NULL
                AND NOT EXISTS(SELECT 1 FROM listings WHERE vehicle_id=? AND NOT sold)
                """,l.price(),l.vehicle(),l.vehicle())!=1)
            throw new IllegalStateException("Araç satışa uygun değil veya zaten ilanda.");
        return snapshot();
    }

    synchronized Object bid(Offer o) throws SQLException {
        validate(o);
        if(update(db,"""
                INSERT INTO offers(listing_id,buyer,amount)
                SELECT l.id,p.id,? FROM listings l JOIN players p ON p.id=?
                WHERE l.id=? AND NOT l.sold AND l.seller<>p.id AND NOT p.suspended
                """,o.amount(),o.buyer(),o.listing())!=1)
            throw new IllegalStateException("İlan veya alıcı teklife uygun değil.");
        return snapshot();
    }

    synchronized Object sell(Sale sale) throws SQLException {
        if(sale==null || sale.offer()==null) throw new IllegalArgumentException("Teklif seçin.");
        db.setAutoCommit(false);
        try {
            var row=rows(db,"""
                SELECT l.id,l.seller,l.vehicle_id,o.buyer,o.amount FROM offers o JOIN listings l ON o.listing_id=l.id
                WHERE o.id=? AND NOT l.sold FOR UPDATE
                """,sale.offer()).stream().findFirst().orElseThrow();
            int amount=(int)row.get("amount");
            Object buyer=row.get("buyer"), seller=row.get("seller");
            update(db,"UPDATE listings SET sold=TRUE WHERE id=?",row.get("id"));
            if(update(db,"UPDATE players SET balance=balance-?,revision=revision+1 WHERE id=? AND balance>=? AND NOT suspended",
                    amount,buyer,amount)!=1) throw new IllegalStateException("Bakiye yetersiz veya alıcı askıda.");
            if(update(db,"UPDATE players SET balance=balance+?,revision=revision+1 WHERE id=? AND NOT suspended",
                    amount,seller)!=1) throw new IllegalStateException("Satıcı askıda.");
            if(update(db,"UPDATE vehicles SET owner_id=? WHERE id=? AND owner_id=?",buyer,row.get("vehicle_id"),seller)!=1)
                throw new IllegalStateException("Araç sahibi değişmiş.");
            update(db,"INSERT INTO transactions(offer_id) VALUES(?)",sale.offer());
            db.commit();
        } catch(SQLException | RuntimeException e) {
            db.rollback();
            throw e;
        } finally { db.setAutoCommit(true); }
        return snapshot();
    }
    public void close() throws SQLException { db.close(); }
}
