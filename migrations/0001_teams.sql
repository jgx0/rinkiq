CREATE TABLE users(id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE COLLATE NOCASE);
CREATE TABLE teams(id TEXT PRIMARY KEY,name TEXT NOT NULL,color TEXT NOT NULL,logo TEXT,synthetic INTEGER NOT NULL DEFAULT 0);
CREATE TABLE memberships(team TEXT REFERENCES teams(id),user TEXT REFERENCES users(id),role TEXT NOT NULL CHECK(role IN ('owner','administrator','coach','statistician','viewer')),PRIMARY KEY(team,user));
CREATE INDEX by_user ON memberships(user,team);
CREATE TABLE preferences(user TEXT REFERENCES users(id),team TEXT REFERENCES teams(id),data TEXT NOT NULL,PRIMARY KEY(user,team));
CREATE TABLE seasons(team TEXT REFERENCES teams(id),id TEXT NOT NULL,name TEXT NOT NULL,PRIMARY KEY(team,id), UNIQUE(team,name));
CREATE TABLE players(team TEXT REFERENCES teams(id),id TEXT NOT NULL,name TEXT NOT NULL,hand TEXT NOT NULL,PRIMARY KEY(team,id));
CREATE TABLE rosters(team TEXT,season TEXT,player TEXT,number INTEGER NOT NULL CHECK(number BETWEEN 0 AND 99),pos TEXT NOT NULL,
 PRIMARY KEY(team,season,player), UNIQUE(team,season,number), FOREIGN KEY(team,season) REFERENCES seasons(team,id),FOREIGN KEY(team,player) REFERENCES players(team,id));
CREATE TABLE opponents(team TEXT REFERENCES teams(id),id TEXT,name TEXT COLLATE NOCASE NOT NULL,PRIMARY KEY(team,id),UNIQUE(team,name));
CREATE TABLE games(team TEXT,id TEXT,season TEXT,opponent TEXT,date TEXT NOT NULL,home INTEGER NOT NULL,kind TEXT NOT NULL,minutes INTEGER NOT NULL,periods INTEGER NOT NULL,ot INTEGER NOT NULL,notes TEXT NOT NULL DEFAULT '',official TEXT,
 PRIMARY KEY(team,id),FOREIGN KEY(team,season) REFERENCES seasons(team,id),FOREIGN KEY(team,opponent) REFERENCES opponents(team,id), UNIQUE(team,season,opponent,date));
CREATE INDEX schedule ON games(team,season,date,id);
CREATE TABLE game_clock(team TEXT,game TEXT,period INTEGER NOT NULL DEFAULT 1,remaining INTEGER NOT NULL,anchor INTEGER,running INTEGER DEFAULT 0,status TEXT DEFAULT 'Scheduled',rev INTEGER DEFAULT 0,PRIMARY KEY(team,game),FOREIGN KEY(team,game) REFERENCES games(team,id));
CREATE TRIGGER clock_init AFTER INSERT ON games BEGIN
 INSERT INTO game_clock(team,game,remaining) VALUES(NEW.team,NEW.id,NEW.minutes*60);
END;
CREATE TABLE lines(team TEXT,id TEXT,season TEXT,name TEXT NOT NULL,kind TEXT NOT NULL,players TEXT NOT NULL,PRIMARY KEY(team,id),FOREIGN KEY(team,season) REFERENCES seasons(team,id));
CREATE INDEX line_season ON lines(team,season);
CREATE TABLE audit_logs(id INTEGER PRIMARY KEY,team TEXT REFERENCES teams(id),user TEXT REFERENCES users(id),action TEXT NOT NULL,target TEXT NOT NULL,created INTEGER DEFAULT(unixepoch()));
CREATE INDEX history ON audit_logs(team,id);
CREATE TABLE files(team TEXT REFERENCES teams(id),id TEXT,name TEXT,mime TEXT,size INTEGER,PRIMARY KEY(team,id));
CREATE TABLE xg_models(id TEXT PRIMARY KEY,description TEXT NOT NULL);
INSERT INTO xg_models VALUES ('baseline-1','Hand-set logistic model, unvalidated');
CREATE TABLE event_revisions(seq INTEGER PRIMARY KEY AUTOINCREMENT,team TEXT NOT NULL,game TEXT NOT NULL,op TEXT NOT NULL,id TEXT NOT NULL,rev INTEGER NOT NULL,user TEXT NOT NULL REFERENCES users(id),created INTEGER NOT NULL,data TEXT NOT NULL CHECK(json_valid(data)),model TEXT REFERENCES xg_models(id) DEFAULT 'baseline-1',
 UNIQUE(team,game,op),UNIQUE(team,game,id,rev),FOREIGN KEY(team,game) REFERENCES games(team,id));
CREATE INDEX replay ON event_revisions(team,game,seq);
CREATE TABLE game_events(team TEXT,game TEXT,id TEXT,seq INTEGER REFERENCES event_revisions(seq),rev INTEGER NOT NULL,data TEXT NOT NULL,
 type TEXT GENERATED ALWAYS AS (json_extract(data,'$.type')) STORED,
 side TEXT GENERATED ALWAYS AS (json_extract(data,'$.side')) STORED,
 removed INTEGER GENERATED ALWAYS AS (json_extract(data,'$.removed')) STORED,
 player TEXT GENERATED ALWAYS AS (json_extract(data,'$.player')) STORED,
 PRIMARY KEY(team,game,id),FOREIGN KEY(team,game) REFERENCES games(team,id),FOREIGN KEY(team,player) REFERENCES players(team,id));
CREATE INDEX game_feed ON game_events(team,game,seq);
CREATE INDEX by_player ON game_events(team,player,type);
CREATE TABLE team_stats(team TEXT,game TEXT,side TEXT,goals INTEGER DEFAULT 0,shots INTEGER DEFAULT 0,PRIMARY KEY(team,game,side),FOREIGN KEY(team,game) REFERENCES games(team,id));
CREATE TABLE player_stats(team TEXT,game TEXT,player TEXT,goals INTEGER DEFAULT 0,shots INTEGER DEFAULT 0,PRIMARY KEY(team,game,player),FOREIGN KEY(team,game) REFERENCES games(team,id),FOREIGN KEY(team,player) REFERENCES players(team,id));
CREATE TABLE shifts(team TEXT,game TEXT,id TEXT,player TEXT,period INTEGER,clock INTEGER,kind TEXT,PRIMARY KEY(team,game,id),FOREIGN KEY(team,game,id) REFERENCES game_events(team,game,id),FOREIGN KEY(team,player) REFERENCES players(team,id));
CREATE TABLE penalties(team TEXT,game TEXT,id TEXT,minutes INTEGER,PRIMARY KEY(team,game,id),FOREIGN KEY(team,game,id) REFERENCES game_events(team,game,id));
-- Replace just one contribution on correction. Inserting the revision and updating all projections is atomic.
CREATE TRIGGER project AFTER INSERT ON event_revisions BEGIN
 UPDATE team_stats SET goals=goals-1 WHERE team=NEW.team AND game=NEW.game AND side=(SELECT side FROM game_events WHERE team=NEW.team AND game=NEW.game AND id=NEW.id AND type='Goal' AND removed=0);
 UPDATE team_stats SET shots=shots-1 WHERE team=NEW.team AND game=NEW.game AND side=(SELECT side FROM game_events WHERE team=NEW.team AND game=NEW.game AND id=NEW.id AND type IN ('Goal','Shot','Save') AND removed=0);
 UPDATE player_stats SET goals=goals-1 WHERE team=NEW.team AND game=NEW.game AND player=(SELECT player FROM game_events WHERE team=NEW.team AND game=NEW.game AND id=NEW.id AND type='Goal' AND removed=0);
 UPDATE player_stats SET shots=shots-1 WHERE team=NEW.team AND game=NEW.game AND player=(SELECT player FROM game_events WHERE team=NEW.team AND game=NEW.game AND id=NEW.id AND type IN ('Goal','Shot','Save') AND removed=0);
 INSERT INTO game_events(team,game,id,seq,rev,data) VALUES(NEW.team,NEW.game,NEW.id,NEW.seq,NEW.rev,NEW.data)
 ON CONFLICT(team,game,id) DO UPDATE SET seq=excluded.seq,rev=excluded.rev,data=excluded.data;
 INSERT INTO team_stats(team,game,side,goals,shots) SELECT team,game,side,type='Goal',type IN ('Goal','Shot','Save') FROM game_events WHERE team=NEW.team AND game=NEW.game AND id=NEW.id AND removed=0
 ON CONFLICT(team,game,side) DO UPDATE SET goals=goals+excluded.goals,shots=shots+excluded.shots;
 INSERT INTO player_stats(team,game,player,goals,shots) SELECT team,game,player,type='Goal',type IN ('Goal','Shot','Save') FROM game_events WHERE team=NEW.team AND game=NEW.game AND id=NEW.id AND removed=0 AND player IS NOT NULL
 ON CONFLICT(team,game,player) DO UPDATE SET goals=goals+excluded.goals,shots=shots+excluded.shots;
 DELETE FROM shifts WHERE team=NEW.team AND game=NEW.game AND id=NEW.id;
 INSERT INTO shifts SELECT team,game,id,player,json_extract(data,'$.period'),json_extract(data,'$.clock'),type FROM game_events WHERE team=NEW.team AND game=NEW.game AND id=NEW.id AND removed=0 AND type IN ('Shift on','Shift off');
 DELETE FROM penalties WHERE team=NEW.team AND game=NEW.game AND id=NEW.id;
 INSERT INTO penalties SELECT team,game,id,json_extract(data,'$.minutes') FROM game_events WHERE team=NEW.team AND game=NEW.game AND id=NEW.id AND removed=0 AND type='Penalty';
END;
CREATE TABLE videos(team TEXT,game TEXT,id TEXT,source TEXT,url TEXT,offset REAL,status TEXT,PRIMARY KEY(team,game,id),FOREIGN KEY(team,game) REFERENCES games(team,id));
CREATE TABLE bookmarks(team TEXT,game TEXT,id TEXT,seconds REAL,body TEXT,PRIMARY KEY(team,id),FOREIGN KEY(team,game) REFERENCES games(team,id));
CREATE TABLE diagrams(team TEXT,game TEXT,id TEXT,name TEXT,data TEXT,PRIMARY KEY(team,id),FOREIGN KEY(team,game) REFERENCES games(team,id));
CREATE TABLE scouting_reports(team TEXT,game TEXT,id TEXT,body TEXT,PRIMARY KEY(team,id),FOREIGN KEY(team,game) REFERENCES games(team,id));
CREATE TABLE notes(team TEXT,game TEXT,id TEXT,kind TEXT,player TEXT,body TEXT,done INTEGER DEFAULT 0,PRIMARY KEY(team,id),FOREIGN KEY(team,game) REFERENCES games(team,id),FOREIGN KEY(team,player) REFERENCES players(team,id));
CREATE TABLE dataset_versions(team TEXT,game TEXT,id TEXT,name TEXT,spec TEXT,through INTEGER,PRIMARY KEY(team,id),FOREIGN KEY(team,game) REFERENCES games(team,id));
CREATE TABLE import_jobs(team TEXT REFERENCES teams(id),id TEXT,kind TEXT,rows INTEGER,status TEXT,PRIMARY KEY(team,id));
CREATE INDEX videos_game ON videos(team,game);
CREATE INDEX bookmarks_game ON bookmarks(team,game);
CREATE INDEX diagrams_game ON diagrams(team,game);
CREATE INDEX scouting_reports_game ON scouting_reports(team,game);
CREATE INDEX notes_game ON notes(team,game);
CREATE INDEX dataset_versions_game ON dataset_versions(team,game);
