package tr.sari;

import java.util.Set;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class AccessTest {
    private final Access reader=new Access("u","U","Destek",Set.of("players.read","support"),100);
    @Test void sessionIsReadable(){ assertTrue(reader.allows("/api/session","GET")); }
    @Test void logoutIsAccessible(){ assertTrue(reader.allows("/api/logout","POST")); }
    @Test void playerProfileVisible(){ assertTrue(reader.allows("/api/players","GET")); }
    @Test void playerChangesBlocked(){ assertFalse(reader.allows("/api/players","POST")); }
    @Test void repliesAllowed(){ assertTrue(reader.allows("/api/support","POST")); }
    @Test void campaignPublishBlocked(){ assertFalse(reader.allows("/api/campaigns/publish","POST")); }
    @Test void marketHidden(){ assertFalse(reader.allows("/api/market","GET")); }
    @Test void auditHidden(){ assertFalse(reader.allows("/api/audit","GET")); }
    @Test void noUnknownRoute(){ assertFalse(reader.allows("/api/other","GET")); }
    @Test void noMethodFallback(){ assertFalse(reader.allows("/api/players","DELETE")); }
}
