INSERT INTO users VALUES ('demo','Deniz Yönetici'),('mod','Ege Moderatör'),('destek','Ada Destek');
INSERT INTO roles VALUES ('admin','Süper Admin'),('moderator','Moderatör'),('support','Destek Personeli');
INSERT INTO permissions VALUES ('players.read'),('players.write'),('support'),('campaigns'),('market'),('audit'),('roles');
INSERT INTO user_roles VALUES ('demo','admin'),('mod','moderator'),('destek','support');
INSERT INTO role_permissions SELECT 'admin',id FROM permissions;
INSERT INTO role_permissions VALUES ('moderator','players.read'),('moderator','players.write'),('moderator','support'),
 ('support','players.read'),('support','support');
INSERT INTO cities VALUES (6,'Ankara'),(44,'Malatya');
INSERT INTO players VALUES ('demo-0','Deniz','demo0',6,600000,1,false,0),('demo-1','Ege','demo1',44,300000,1,false,0);
INSERT INTO ticket_categories VALUES (1,'Garaj'),(2,'İlan');
INSERT INTO tickets VALUES (1,'demo-0','Garaj görünümü','Aldığım araç garajda görünmüyor.',false,0,1),
 (2,'demo-1','İlan süresi','İlanın süresini nereden görebilirim?',false,0,2);
INSERT INTO vehicle_brands VALUES (1,'Anka'),(2,'Eksen');
INSERT INTO vehicle_models VALUES (1,1,'Ada'),(2,2,'Kuzey');
INSERT INTO vehicles VALUES ('A',1,'demo-0'),('B',2,'demo-1'),('C',2,'demo-0');
INSERT INTO listings(vehicle_id,seller,price) VALUES ('A','demo-0',150000);
INSERT INTO offers(listing_id,buyer,amount) VALUES (1,'demo-1',140000);
