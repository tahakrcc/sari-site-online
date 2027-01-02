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

    private void as(String username) throws Exception {
        assertEquals(200,call("login",new Sessions.Login(username,username)).statusCode());
    }
    private com.fasterxml.jackson.databind.JsonNode read(String endpoint) throws Exception {
        var result=call(endpoint,null);
        assertEquals(200,result.statusCode(),result.body());
        return Server.JSON.readTree(result.body());
    }

    @Test void supportCanReadButNotChangePlayer() throws Exception {
        as("destek");
        var before=read("players");
        assertEquals(403,call("players",new CommunityStore.Edit("demo-1",44,false,0)).statusCode());
        assertEquals(before,read("players"));
    }

    @Test void supportAnswersTickets() throws Exception {
        as("destek");
        assertEquals(200,call("support",new CommunityStore.Action(1,"reply","Yanıt",0)).statusCode());
        assertEquals("Garaj",read("support").get(0).get("category").asText());
        assertEquals("Yanıt",read("support").get(0).get("replies").get(0).asText());
    }

    @Test void moderatorEditsPlayer() throws Exception {
        as("mod");
        assertEquals("Moderatör",read("session").get("role").asText());
        assertEquals(200,call("players",new CommunityStore.Edit("demo-1",44,true,0)).statusCode());
        assertTrue(read("players").get(1).get("suspended").asBoolean());
    }

    @Test void moderatorCannotPublish() throws Exception {
        var c=save(draft);
        as("mod");
        assertEquals(403,publish(c));
        assertEquals(403,call("campaigns",null).statusCode());
        as("demo");
        assertEquals("draft",read("campaigns").get(0).get("status").asText());
    }

    @Test void limitedRolesCannotInspectAuditOrTrade() throws Exception {
        for(var actor:List.of("mod","destek")){
            as(actor);
            for(var path:List.of("audit","market")) assertEquals(403,call(path,null).statusCode());
            for(var path:List.of("listings","offers","sales","operations")) assertEquals(403,call(path,Map.of()).statusCode());
        }
    }

    @Test void signInRequiresMatchingPassword() throws Exception {
        assertEquals(401,call("login",new Sessions.Login("mod","demo")).statusCode());
        assertEquals("demo",read("session").get("username").asText());
    }

    @Test void auditRetainsAuthorAfterRoleSwitch() throws Exception {
        as("mod");
        call("support",new CommunityStore.Action(1,"close",null,0));
        as("demo");
        var change=read("audit").get(1);
        assertEquals("mod",change.get("username").asText());
        assertEquals("/api/support",change.get("operation").asText());
    }

    @Test void auditRecordsPreviewWithoutPublishing() throws Exception {
        assertEquals(200,call("operations",new Market.Note("broadcast","Test")).statusCode());
        assertEquals("broadcast: Test",read("audit").get(0).get("operation").asText());
        assertEquals(422,call("operations",new Market.Note("broadcast"," ")).statusCode());
    }

    @Test void marketJoinsOwnerBrandAndModel() throws Exception {
        var a=read("market").get("vehicles").get(0);
        assertEquals("Anka",a.get("brand").asText());
        assertEquals("Ada",a.get("model").asText());
        assertEquals("Deniz",a.get("owner").asText());
    }

    @Test void duplicateListingRejected() throws Exception {
        var listing=new Market.Listing("B",225000);
        assertEquals(200,call("listings",listing).statusCode());
        assertEquals(409,call("listings",listing).statusCode());
        assertEquals(2,read("market").get("listings").size());
    }

    @Test void unknownVehicleCannotBeOffered() throws Exception {
        assertEquals(409,call("listings",new Market.Listing("K",30)).statusCode());
        assertEquals(1,read("market").get("listings").size());
    }

    @Test void ownerCannotBidOnOwnListing() throws Exception {
        assertEquals(409,call("offers",new Market.Offer(1L,"demo-0",100)).statusCode());
        assertEquals(1,read("market").get("offers").size());
    }

    @Test void saleChangesOwnerAndBalances() throws Exception {
        assertEquals(200,call("sales",new Market.Sale(1L)).statusCode());
        var data=read("market");
        assertEquals("Ege",data.get("vehicles").get(0).get("owner").asText());
        assertEquals(140000,data.get("transactions").get(0).get("amount").asInt());
        var players=read("players");
        assertEquals(740000,players.get(0).get("balance").asInt());
        assertEquals(160000,players.get(1).get("balance").asInt());
        assertEquals(409,call("players",new CommunityStore.Edit("demo-0",3,false,0)).statusCode());
    }

    @Test void insufficientBalanceRollsBackListing() throws Exception {
        assertEquals(200,call("offers",new Market.Offer(1L,"demo-1",350000)).statusCode());
        var before=read("market");
        assertEquals(409,call("sales",new Market.Sale(2L)).statusCode());
        assertEquals(before,read("market"));
    }

    @Test void suspendedSellerRollsBackDebit() throws Exception {
        call("players",new CommunityStore.Edit("demo-0",1,true,0));
        var before=read("players");
        assertEquals(409,call("sales",new Market.Sale(1L)).statusCode());
        assertEquals(before,read("players"));
    }

    @Test void doubleSaleCannotMoveMoneyTwice() throws Exception {
        var sale=new Market.Sale(1L);
        assertEquals(200,call("sales",sale).statusCode());
        assertEquals(404,call("sales",sale).statusCode());
        assertEquals(1,read("market").get("transactions").size());
    }

    @Test void linksCampaignToVehicleWithoutChangingOwner() throws Exception {
        var before=read("market");
        var c=save(new Campaign(null,"Sıra",10L,20L,5,List.of("B","A"),null,0));
        assertEquals(c,Server.JSON.readValue(read("campaigns").get(0).toString(),Campaign.class));
        assertEquals(before,read("market"));
    }

    @Test void twentyTablesAndForeignKeys() throws Exception {
        try(var db=Database.open("jdbc:h2:mem:"+UUID.randomUUID())) {
            assertEquals(20,Database.rows(db,"SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA='PUBLIC'").size());
            assertThrows(java.sql.SQLException.class,()->Database.update(db,"INSERT INTO replies(ticket_id,body) VALUES(999,'test')"));
            assertThrows(java.sql.SQLException.class,()->Database.update(db,"DELETE FROM players WHERE id='demo-0'"));
            assertThrows(java.sql.SQLException.class,()->Database.update(db,"INSERT INTO user_roles VALUES('destek','unknown')"));
        }
    }

    @Test void roleAssignmentChangesPermissionOnNextLogin() throws Exception {
        assertEquals(3,read("roles").size());
        assertEquals(200,call("roles",new Sessions.Assignment("destek","moderator")).statusCode());
        as("destek");
        assertEquals(200,call("players",new CommunityStore.Edit("demo-1",3,false,0)).statusCode());
        assertEquals(403,call("roles",new Sessions.Assignment("mod","support")).statusCode());
    }

    @Test void ownerRoleCannotBeOverwrittenOrGranted() throws Exception {
        assertEquals(422,call("roles",new Sessions.Assignment("demo","support")).statusCode());
        assertEquals(422,call("roles",new Sessions.Assignment("mod","admin")).statusCode());
        assertEquals(409,call("roles",new Sessions.Assignment("mod","moderator")).statusCode());
        assertEquals("Süper Admin",read("session").get("role").asText());
    }

    @Test void roleChangeRevokesOldSession() throws Exception {
        var login=call("login",new Sessions.Login("mod","mod"));
        String cookie=login.headers().firstValue("Set-Cookie").orElseThrow().split(";")[0];
        var req=HttpRequest.newBuilder(URI.create("http://127.0.0.1:"+server.port()+"/api/session")).header("Cookie",cookie).build();
        var other=HttpClient.newHttpClient();
        assertEquals(200,other.send(req,HttpResponse.BodyHandlers.discarding()).statusCode());
        var admin=HttpClient.newBuilder().cookieHandler(new java.net.CookieManager(null,java.net.CookiePolicy.ACCEPT_ALL)).build();
        for(var path:List.of("login","roles")){
            Object data=path.equals("login")?new Sessions.Login("demo","demo"):new Sessions.Assignment("mod","support");
            var change=HttpRequest.newBuilder(req.uri().resolve(path)).header("Content-Type","application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(Server.JSON.writeValueAsString(data))).build();
            assertEquals(200,admin.send(change,HttpResponse.BodyHandlers.discarding()).statusCode());
        }
        assertEquals(401,other.send(req,HttpResponse.BodyHandlers.discarding()).statusCode());
    }
}
