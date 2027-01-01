package tr.sari;

import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class SessionsTest {
    @Test void enforcesExpiryAndLogout() {
        var sessions = new Sessions(null,false);
        var login = new Sessions.Login("demo","demo");
        String id = sessions.login(login, 10);
        assertEquals(id,sessions.token("other=1; panelSession="+id));
        assertEquals(1800010,sessions.expiry(id,1800009));
        assertEquals(0,sessions.expiry(id,1800010));
        id = sessions.login(login,20);
        sessions.logout(id);
        assertEquals(0,sessions.expiry(id,21));
        assertNull(sessions.login(null,0));
        assertNull(sessions.login(new Sessions.Login("user","demo"),0));
        assertNull(sessions.login(new Sessions.Login("demo",null),0));
    }

    @Test void stagingRequiresSeparateCredentials() {
        assertThrows(IllegalArgumentException.class,() -> new Sessions(null,true));
        assertThrows(IllegalArgumentException.class,() -> new Sessions("demo",true));
        var sessions = new Sessions(java.util.UUID.randomUUID().toString(),true);
        assertNull(sessions.login(new Sessions.Login("demo","demo"),0));
        assertTrue(sessions.cookie(null).contains("; Secure"));
    }
}
