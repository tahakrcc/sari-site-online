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

    @Test void editsPlayerOnceAndValidatesLevel() throws Exception {
        var edit = new CommunityStore.Edit("demo-0",42,true,0);
        assertEquals(200,call("players",edit).statusCode());
        assertEquals(409,call("players",edit).statusCode());
        assertEquals(422,call("players",new CommunityStore.Edit("demo-0",101,false,1)).statusCode());
        assertEquals(404,call("players",new CommunityStore.Edit("missing",1,false,0)).statusCode());
        var first = Server.JSON.readTree(call("players",null).body()).get(0);
        assertTrue(first.get("suspended").asBoolean());
        assertEquals(42,first.get("level").asInt());
    }

    @Test void handlesTicketsAtomically() throws Exception {
        var reply = new CommunityStore.Action(1,"reply"," Mesaj ",0);
        assertEquals(422,call("support",Map.of()).statusCode());
        assertEquals(200,call("support",reply).statusCode());
        assertEquals(409,call("support",reply).statusCode());
        assertEquals(200,call("support",new CommunityStore.Action(1,"close",null,1)).statusCode());
        assertEquals(409,call("support",new CommunityStore.Action(1,"reply","tekrar",2)).statusCode());
        assertEquals(200,call("support",new CommunityStore.Action(1,"reopen",null,2)).statusCode());
        var first = Server.JSON.readTree(call("support",null).body()).get(0);
        assertEquals(3,first.get("revision").asInt());
        assertEquals("[\"Mesaj\"]",first.get("replies").toString());
        assertFalse(first.get("closed").asBoolean());
        assertEquals("Deniz",first.get("playerName").asText());
    }

    @Test void rejectsInvalidRoutesAndFormats() throws Exception {
        assertEquals(405,call("missing",null).statusCode());
        assertEquals(404,call("missing",Map.of()).statusCode());
        assertEquals(200,call("health",null).statusCode());
        assertEquals(422,call("campaigns/publish","null").statusCode());
        assertEquals(422,call("campaigns/publish",Map.of("id",1)).statusCode());
        assertEquals(422,call("campaigns/publish",Map.of("revision",0)).statusCode());
        assertEquals(422,call("campaigns",new Campaign(null,"Test",1L,2L,0,List.of(),null,1)).statusCode());
        assertEquals(422,call("support","null").statusCode());
        assertEquals(422,call("support",Map.of("id",1)).statusCode());
        assertEquals(422,call("support",Map.of("id",1,"revision",0)).statusCode());
        var req = HttpRequest.newBuilder(URI.create("http://127.0.0.1:"+server.port()+"/api/players"))
                .POST(HttpRequest.BodyPublishers.ofString("{}"));
        assertEquals(415,client.send(req.build(),HttpResponse.BodyHandlers.ofString()).statusCode());
        req.header("Content-Type","text/plain");
        assertEquals(415,client.send(req.build(),HttpResponse.BodyHandlers.ofString()).statusCode());
    }

    @Test void servesApplicationAndAssets() throws Exception {
        String base = "http://127.0.0.1:"+server.port();
        var page = client.send(HttpRequest.newBuilder(URI.create(base+"/players/demo-0")).build(),
                HttpResponse.BodyHandlers.ofString());
        assertEquals(200,page.statusCode());
        assertTrue(page.body().contains("Sarı Araba"));
        var assets = java.util.regex.Pattern.compile("/assets/[A-Za-z0-9_.-]+[.](js|css)").matcher(page.body());
        var types = new HashSet<String>();
        while (assets.find()) {
            var res = client.send(HttpRequest.newBuilder(URI.create(base+assets.group())).build(),
                    HttpResponse.BodyHandlers.discarding());
            assertEquals(200,res.statusCode());
            types.add(res.headers().firstValue("Content-Type").orElseThrow());
        }
        assertTrue(types.containsAll(Set.of("text/javascript","text/css")));
        for (String path : List.of("/assets/unknown.js","/assets/bad/path")) {
            var req = HttpRequest.newBuilder(URI.create(base+path)).build();
            assertEquals(404,client.send(req,HttpResponse.BodyHandlers.discarding()).statusCode());
        }
    }

    @Test void survivesRestart(@TempDir Path folder) throws Exception {
        server.close();
        String url = "jdbc:h2:file:"+folder.resolve("db");
        server = new Server(0,url,"test");
        login();
        var row = save(draft);
        assertEquals(200,call("players",new CommunityStore.Edit("demo-0",50,false,0)).statusCode());
        assertEquals(200,call("support",new CommunityStore.Action(1,"reply","kalıcı",0)).statusCode());
        server.close();
        server = new Server(0,url,"test");
        login();
        assertEquals(50,Server.JSON.readTree(call("players",null).body()).get(0).get("level").asInt());
        assertTrue(call("support",null).body().contains("kalıcı"));
        assertEquals(row, Server.JSON.readValue(call("campaigns",null).body(),Campaign[].class)[0]);
        assertNotEquals(row.id(),save(draft).id());
    }
}
