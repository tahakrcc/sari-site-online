package tr.sari;

import java.util.Collections;
import java.util.HashSet;

final class Rules {
    static void validate(Campaign c) {
        if (c == null || c.name() == null || c.name().isBlank() || c.name().length() > 80)
            throw new IllegalArgumentException("Ad 1 ile 80 karakter arasında olmalı.");
        if (c.startsAt() == null || c.endsAt() == null || c.startsAt() < 0 ||
                c.endsAt() > 253402289999999L || c.startsAt() >= c.endsAt())
            throw new IllegalArgumentException("Bitiş başlangıçtan sonra olmalı.");
        if (c.priority() == null || c.priority() < 0 || c.priority() > 1000)
            throw new IllegalArgumentException("Öncelik 0 ile 1000 arasında olmalı.");
        var ids = c.candidateIds();
        if (ids == null || ids.size() > 40 || new HashSet<>(ids).size() != ids.size())
            throw new IllegalArgumentException("En fazla 40 farklı araç seçilebilir.");
        for (String id : ids) {
            if (id == null || !id.matches("[a-zA-Z0-9_-]{1,64}"))
                throw new IllegalArgumentException("Geçersiz araç kimliği.");
        }
    }

    static boolean conflicts(Campaign draft, Campaign other) {
        if (!"published".equals(other.status()) || other.id().equals(draft.id())) return false;
        if (draft.startsAt() >= other.endsAt() || other.startsAt() >= draft.endsAt()) return false;
        return draft.candidateIds().isEmpty() || other.candidateIds().isEmpty()
                || !Collections.disjoint(draft.candidateIds(), other.candidateIds());
    }

    static String transition(String state, String action) {
        if ("draft".equals(state) && "publish".equals(action)) return "published";
        if ("published".equals(state) && "disable".equals(action)) return "disabled";
        throw new IllegalStateException("Bu işlem kampanyanın mevcut durumuna uygun değil.");
    }
}
