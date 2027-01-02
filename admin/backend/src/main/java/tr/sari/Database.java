package tr.sari;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.sql.*;
import java.util.*;
import org.h2.tools.RunScript;

final class Database {
    static Connection open(String url) throws SQLException {
        var db = DriverManager.getConnection(url);
        try (var q = db.createStatement()) {
            try (var rs = q.executeQuery("SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME='CAMPAIGNS' AND COLUMN_NAME='BODY'")) {
                rs.next();
                if (rs.getInt(1)>0) throw new SQLException("Eski ödev verisi korunuyor. Yeni bir H2 yolu seçin.");
            }
            script(db,"schema.sql");
            db.setAutoCommit(false);
            if (rows(db,"SELECT username FROM users").isEmpty()) script(db,"seed.sql");
            db.commit();
            db.setAutoCommit(true);
            return db;
        } catch (Exception e) {
            db.rollback();
            db.close();
            throw new SQLException(e);
        }
    }

    private static void script(Connection db, String file) throws Exception {
        try (var in = new InputStreamReader(Database.class.getResourceAsStream("/"+file),StandardCharsets.UTF_8)) {
            RunScript.execute(db,in);
        }
    }

    static PreparedStatement query(Connection db,String sql,Object... args) throws SQLException {
        var statement = db.prepareStatement(sql);
        for(int i=0;i<args.length;i++) statement.setObject(i+1,args[i]);
        return statement;
    }

    static int update(Connection db,String sql,Object... args) throws SQLException {
        try(var q=query(db,sql,args)) { return q.executeUpdate(); }
    }

    static List<Map<String,Object>> rows(Connection db,String sql,Object... args) throws SQLException {
        var results = new ArrayList<Map<String,Object>>();
        try(var q=query(db,sql,args);var rs=q.executeQuery()) {
            var meta=rs.getMetaData();
            while(rs.next()) {
                var row=new LinkedHashMap<String,Object>();
                for(int i=1;i<=meta.getColumnCount();i++)
                    row.put(meta.getColumnLabel(i).toLowerCase(Locale.ROOT),rs.getObject(i));
                results.add(row);
            }
        }
        return results;
    }
}
