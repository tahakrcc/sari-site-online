package tr.sari;

import java.util.*;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class AiGeneratedTest {
    private final String url="jdbc:h2:mem:"+UUID.randomUUID();

    @Test void emptySale() throws Exception {
        try (var market=new Market(url)) {
            assertThrows(IllegalArgumentException.class,()->market.sell(new Market.Sale(null)));
            assertThrows(IllegalArgumentException.class,()->market.sell(null));
        }
    }

    @Test void missingToken() throws Exception {
        try (var sessions=new Sessions(url,null,false)) {
            assertNull(sessions.token("theme=dark"));
        }
    }

    @Test void nullUsername() throws Exception {
        try (var sessions=new Sessions(url,null,false)) {
            assertNull(sessions.login(new Sessions.Login(null,"mod"),1));
        }
    }

    @Test void twoReplies() throws Exception {
        try (var store=new CommunityStore(url)) {
            store.act(new CommunityStore.Action(1,"reply","Bilgi",0));
            var rows=store.act(new CommunityStore.Action(1,"reply","Son",1));
            assertEquals(2,rows.size());
            assertEquals(List.of("Bilgi","Son"),rows.getFirst().replies());
        }
    }

    @Test void unknownTicket() throws Exception {
        try (var store=new CommunityStore(url)) {
            var before=store.tickets();
            assertThrows(NoSuchElementException.class,()->store.act(new CommunityStore.Action(404,"close",null,0)));
            assertEquals(before,store.tickets());
        }
    }
}
