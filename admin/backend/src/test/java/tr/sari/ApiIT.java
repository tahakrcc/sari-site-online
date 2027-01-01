package tr.sari;

import java.net.URI;
import java.net.http.*;
import java.nio.file.Path;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;
import static org.junit.jupiter.api.Assertions.*;

class ApiIT {
    private Server server;
    private final HttpClient client = HttpClient.newBuilder().cookieHandler(
            new java.net.CookieManager(null,java.net.CookiePolicy.ACCEPT_ALL)).build();
    private final Campaign draft = new Campaign(null,"Akşam",100L,300L,0,List.of("car1"),null,0);

    @BeforeEach void start() throws Exception {
        server = new Server(0,"jdbc:h2:mem:"+UUID.randomUUID(),"test");
        login();
    }

    private void login() throws Exception {
        var result = call("login",new Sessions.Login("demo","demo"));
        assertEquals(200,result.statusCode());
        assertTrue(result.headers().firstValue("Set-Cookie").orElseThrow().contains("HttpOnly"));
    }

    @Test void requiresSessionAndRevokesOnLogout() throws Exception {
        assertTrue(Server.JSON.readTree(call("session",null).body()).get("expiresAt").asLong() > System.currentTimeMillis());
        assertEquals(200,call("logout",Map.of()).statusCode());
        assertEquals(401,call("campaigns",null).statusCode());
        assertEquals(401,call("campaigns",draft).statusCode());
        assertEquals(401,call("login",new Sessions.Login("demo","wrong")).statusCode());
        assertEquals(401,call("session",null).statusCode());
    }

    @AfterEach void stop() { server.close(); }

    private HttpResponse<String> call(String path, Object body) throws Exception {
        var req = HttpRequest.newBuilder(URI.create("http://127.0.0.1:"+server.port()+"/api/"+path));
        if (body != null) {
            String json = body instanceof String s ? s : Server.JSON.writeValueAsString(body);
            req.header("Content-Type","application/json").POST(HttpRequest.BodyPublishers.ofString(json));
        }
        return client.send(req.build(), HttpResponse.BodyHandlers.ofString());
    }

    private Campaign save(Campaign c) throws Exception {
        var r = call("campaigns",c);
        assertEquals(200,r.statusCode(),r.body());
        return Server.JSON.readValue(r.body(),Campaign.class);
    }

    private int publish(Campaign c) throws Exception {
        return call("campaigns/publish",new Server.Change(c.id(),c.revision())).statusCode();
    }

    @Test void savesEditsAndDisables() throws Exception {
        var first = save(draft);
        var second = save(first);
        assertEquals(1,second.revision());
        assertEquals(409,call("campaigns",first).statusCode());
        assertEquals(200,publish(second));
        assertEquals(409,publish(second));
        var live = second.withState(second.id(),"published",2);
        assertEquals(409,call("campaigns", live).statusCode());
        assertEquals(200,call("campaigns/disable",new Server.Change(live.id(),2)).statusCode());
        assertEquals("disabled",Server.JSON.readTree(call("campaigns",null).body()).get(0).get("status").asText());
    }

    @Test void checksConflictsWithoutWriting() throws Exception {
        assertEquals(200,publish(save(draft)));
        var report = Server.JSON.readTree(call("campaigns/check",draft).body());
        assertFalse(report.get("valid").asBoolean());
        assertEquals("Akşam", report.get("overlaps").get(0).get("name").asText());
        assertEquals(1,Server.JSON.readTree(call("campaigns",null).body()).size());
        assertEquals(409,publish(save(draft)));
        assertEquals(200,publish(save(new Campaign(null,"Bitişik",300L,400L,1,List.of(),null,0))));
    }

    @Test void competingPublishesHaveOneWinner() throws Exception {
        var a = save(draft);
        var b = save(draft);
        try (var pool = Executors.newVirtualThreadPerTaskExecutor()) {
            var x = pool.submit(() -> publish(a));
            var y = pool.submit(() -> publish(b));
            var codes = new ArrayList<>(List.of(x.get(), y.get()));
            Collections.sort(codes);
            assertEquals(List.of(200,409), codes);
        }
    }

    @Test void rejectsAmbiguousPriority() throws Exception {
        String json = """
                {"name":"Öncelik","startsAt":10,"endsAt":20,"priority":1001,
                 "priority":0,"candidateIds":[],"revision":0}
                """;
        assertEquals(400, call("campaigns",json).statusCode(), "Aynı alan iki kez gönderilmemeli.");
        assertEquals("[]", call("campaigns",null).body());
    }

    @Test void rejectsBadData() throws Exception {
        assertEquals(400,call("campaigns","{").statusCode());
        assertEquals(422,call("campaigns", new Campaign(null,"",1L,2L,5,List.of(),null,0)).statusCode());
        assertEquals(404,call("campaigns/publish",new Server.Change(100L,0)).statusCode());
        assertEquals(413,call("campaigns"," ".repeat(17000)).statusCode());
        assertEquals("[]",call("campaigns",null).body());
    }

    @Test void survivesRestart(@TempDir Path folder) throws Exception {
        server.close();
        String url = "jdbc:h2:file:"+folder.resolve("db");
        server = new Server(0,url,"test");
        login();
        var row = save(draft);
        server.close();
        server = new Server(0,url,"test");
        login();
        assertEquals(row, Server.JSON.readValue(call("campaigns",null).body(),Campaign[].class)[0]);
        assertNotEquals(row.id(),save(draft).id());
    }
}
