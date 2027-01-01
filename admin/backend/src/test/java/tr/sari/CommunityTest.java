package tr.sari;

import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;
import static tr.sari.CommunityStore.*;

class CommunityTest {
    @Test void checksLevelBoundaries() {
        for (int level : new int[]{1,100}) validate(new Edit("p",level,false,0));
        for (var edit : new Edit[]{null,new Edit(null,1,false,0),new Edit("p",1,null,0),
                new Edit("p",1,false,null),new Edit("p",null,true,0),new Edit("p",0,false,0),
                new Edit("p",101,false,0)})
            assertThrows(IllegalArgumentException.class,() -> validate(edit));
    }

    @Test void checksTicketTransitions() {
        assertTrue(nextState(false,"close",null));
        assertFalse(nextState(true,"reopen",null));
        assertThrows(IllegalStateException.class,() -> nextState(true,"close",null));
        assertThrows(IllegalStateException.class,() -> nextState(false,"reopen",null));
        assertThrows(IllegalStateException.class,() -> nextState(true,"reply","a"));
        assertThrows(IllegalStateException.class,() -> nextState(false,"other",null));
    }

    @Test void checksReplyLength() {
        for (var text : new String[]{null,"  ","x".repeat(1001)})
            assertThrows(IllegalArgumentException.class,() -> nextState(false,"reply",text));
        assertFalse(nextState(false,"reply","a"));
        assertFalse(nextState(false,"reply","x".repeat(1000)));
    }
}
