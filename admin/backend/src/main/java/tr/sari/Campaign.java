package tr.sari;

import java.util.List;

record Campaign(Long id, String name, Long startsAt, Long endsAt, Integer priority,
                List<String> candidateIds, String status, int revision) {
    Campaign withState(long key, String state, int version) {
        return new Campaign(key, name.strip(), startsAt, endsAt, priority,
                List.copyOf(candidateIds), state, version);
    }
}
