package tr.sari;

import java.util.*;

record Access(String username,String name,String role,Set<String> permissions,long expiresAt) {
    static String required(String path,String method) {
        return switch(path) {
            case "/api/players" -> "GET".equals(method) ? "players.read" : "players.write";
            case "/api/support" -> "support";
            case "/api/campaigns","/api/campaigns/check","/api/campaigns/publish","/api/campaigns/disable" -> "campaigns";
            case "/api/market","/api/listings","/api/offers","/api/sales" -> "market";
            case "/api/operations" -> "market";
            case "/api/roles" -> "roles";
            case "/api/audit" -> "audit";
            case "/api/session","/api/logout","/api/login" -> "";
            default -> null;
        };
    }

    boolean allows(String path,String method) {
        String right=required(path,method);
        return right!=null && (right.isEmpty() || permissions.contains(right));
    }
}
