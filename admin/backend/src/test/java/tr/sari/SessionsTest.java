package tr.sari;

import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;
import java.util.UUID;

class SessionsTest {
    @Test void enforcesExpiryAndLogout() throws Exception {
        String url="jdbc:h2:mem:"+UUID.randomUUID();
        try(var db=Database.open(url);var sessions=new Sessions(url,null,false)){
            var login = new Sessions.Login("demo","demo");
            String id = sessions.login(login, 10);
            assertEquals(id,sessions.token("other=1; panelSession="+id));
            assertEquals(1800010,sessions.access(id,1800009).expiresAt());
            assertNull(sessions.access(id,1800010));
            id = sessions.login(login,20);
            sessions.logout(id);
            assertNull(sessions.access(id,21));
            assertNull(sessions.login(null,0));
            assertNull(sessions.login(new Sessions.Login("user","demo"),0));
            assertNull(sessions.login(new Sessions.Login("demo",null),0));
        }
    }

    @Test void stagingRequiresSeparateCredentials() throws Exception {
        String url="jdbc:h2:mem:"+UUID.randomUUID();
        assertThrows(IllegalArgumentException.class,() -> new Sessions(url,null,true));
        assertThrows(IllegalArgumentException.class,() -> new Sessions(url,"demo",true));
        try(var sessions = new Sessions(url,UUID.randomUUID().toString(),true)){
            for(String user: new String[]{"demo","mod","destek"})
                assertNull(sessions.login(new Sessions.Login(user,user),0));
            assertTrue(sessions.cookie(null).contains("; Secure"));
        }
    }
}
