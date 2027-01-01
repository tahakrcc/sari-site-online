package tr.sari;

import java.util.Collections;
import java.util.List;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import static org.junit.jupiter.api.Assertions.*;

class RulesTest {
    private Campaign draft(long from, long to, int priority, List<String> ids) {
        return new Campaign(null, "Fırsat", from, to, priority, ids, null, 0);
    }

    @ParameterizedTest
    @ValueSource(ints = {0, 1, 999, 1000})
    void acceptsBoundaries(int priority) {
        Rules.validate(draft(0, 1, priority, List.of()));
        Rules.validate(draft(1, 2, priority, IntStream.range(0,40).mapToObj(String::valueOf).toList()));
    }

    @ParameterizedTest
    @CsvSource({"10,10,1","11,10,1","-1,10,1","10,11,-1","10,11,1001","1,253402290000000,1"})
    void rejectsInvalidWindowOrPriority(long start, long end, int priority) {
        invalid(draft(start, end, priority, List.of()));
    }

    private void invalid(Campaign c) {
        assertThrows(IllegalArgumentException.class, () -> Rules.validate(c));
    }

    @Test void requiresFields() {
        invalid(null);
        for (String name : new String[]{null, " ", "a".repeat(81)})
            invalid(new Campaign(null, name, 0L, 1L, 0, List.of(), null, 0));
        Rules.validate(new Campaign(null, "a".repeat(80), 0L, 1L, 0, List.of(), null, 0));
        invalid(new Campaign(null,"X",null,1L,0,List.of(),null,0));
        invalid(new Campaign(null,"X",0L,null,0,List.of(),null,0));
        invalid(new Campaign(null,"X",0L,1L,null,List.of(),null,0));
    }

    @Test void validatesVehiclePool() {
        invalid(draft(1,2,0,null));
        invalid(draft(1,2,0,List.of("A","A")));
        invalid(draft(1,2,0,List.of(" ")));
        invalid(draft(1,2,0,Collections.singletonList(null)));
        invalid(draft(1,2,0,IntStream.range(0,41).mapToObj(String::valueOf).toList()));
    }

    @Test void respectsIntervalsPoolsAndStates() {
        var a = draft(10,20,1,List.of("A"));
        var b = draft(15,25,0,List.of("A","B")).withState(1,"published",1);
        assertTrue(Rules.conflicts(a,b));
        assertFalse(Rules.conflicts(b,b));
        assertFalse(Rules.conflicts(a,b.withState(1,"disabled",2)));
        assertFalse(Rules.conflicts(draft(5,15,1,List.of()),b));
        assertFalse(Rules.conflicts(draft(25,30,1,List.of()),b));
        assertFalse(Rules.conflicts(draft(16,20,1,List.of("C")),b));
        assertTrue(Rules.conflicts(draft(1,30,1,List.of()),b));
        assertTrue(Rules.conflicts(a,draft(11,12,1,List.of()).withState(2,"published",0)));
    }

    @Test void onlyAllowsForwardTransitions() {
        assertEquals("published", Rules.transition("draft","publish"));
        assertEquals("disabled", Rules.transition("published","disable"));
        for (String state : List.of("draft","published","disabled"))
            assertThrows(IllegalStateException.class, () -> Rules.transition(state,"edit"));
    }
}
