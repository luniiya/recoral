package com.recoral.app.localdb;

import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteStatement;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import org.json.JSONArray;
import org.json.JSONObject;

// The phone's library store (web/src/lib/localDb.ts), on Android's built-in
// SQLite: no extra libraries, so nothing to load or ship beyond the app's own
// code. Deliberately tiny: the JS side owns the schema (PRAGMA user_version)
// and all SQL, this only runs statements and returns rows. Capacitor runs
// plugin methods on its own background thread, never the UI thread.
@CapacitorPlugin(name = "LocalDb")
public class LocalDbPlugin extends Plugin {

    private SQLiteDatabase db;

    private synchronized SQLiteDatabase db() {
        if (db == null || !db.isOpen()) {
            File file = getContext().getDatabasePath("recoral.db");
            File dir = file.getParentFile();
            if (dir != null && !dir.exists()) dir.mkdirs();
            db = SQLiteDatabase.openOrCreateDatabase(file, null);
        }
        return db;
    }

    // Runs every statement in one transaction: all of them land or none do.
    // Input: { statements: [{ sql, values? }] }
    @PluginMethod
    public void run(PluginCall call) {
        JSArray statements = call.getArray("statements");
        if (statements == null) {
            call.reject("statements is required");
            return;
        }
        SQLiteDatabase database = db();
        database.beginTransaction();
        try {
            for (int i = 0; i < statements.length(); i++) {
                JSONObject entry = statements.getJSONObject(i);
                SQLiteStatement statement = database.compileStatement(entry.getString("sql"));
                try {
                    bind(statement, entry.optJSONArray("values"));
                    statement.execute();
                } finally {
                    statement.close();
                }
            }
            database.setTransactionSuccessful();
            call.resolve();
        } catch (Exception ex) {
            call.reject("LocalDb run failed: " + ex.getMessage(), ex);
        } finally {
            database.endTransaction();
        }
    }

    // Input: { sql, values? }. Output: { rows: [{ column: value }] }.
    @PluginMethod
    public void query(PluginCall call) {
        String sql = call.getString("sql");
        if (sql == null) {
            call.reject("sql is required");
            return;
        }
        try {
            JSArray values = call.getArray("values");
            String[] args = null;
            if (values != null && values.length() > 0) {
                args = new String[values.length()];
                for (int i = 0; i < values.length(); i++) {
                    args[i] = values.isNull(i) ? null : String.valueOf(values.get(i));
                }
            }
            JSArray rows = new JSArray();
            try (Cursor cursor = db().rawQuery(sql, args)) {
                String[] columns = cursor.getColumnNames();
                while (cursor.moveToNext()) {
                    JSObject row = new JSObject();
                    for (int c = 0; c < columns.length; c++) {
                        switch (cursor.getType(c)) {
                            case Cursor.FIELD_TYPE_NULL:
                                row.put(columns[c], JSONObject.NULL);
                                break;
                            case Cursor.FIELD_TYPE_INTEGER:
                                row.put(columns[c], cursor.getLong(c));
                                break;
                            case Cursor.FIELD_TYPE_FLOAT:
                                row.put(columns[c], cursor.getDouble(c));
                                break;
                            default:
                                row.put(columns[c], cursor.getString(c));
                        }
                    }
                    rows.put(row);
                }
            }
            JSObject ret = new JSObject();
            ret.put("rows", rows);
            call.resolve(ret);
        } catch (Exception ex) {
            call.reject("LocalDb query failed: " + ex.getMessage(), ex);
        }
    }

    private static void bind(SQLiteStatement statement, JSONArray values) throws Exception {
        if (values == null) return;
        for (int i = 0; i < values.length(); i++) {
            int index = i + 1;
            Object value = values.get(i);
            if (value == null || value == JSONObject.NULL) {
                statement.bindNull(index);
            } else if (value instanceof Boolean) {
                statement.bindLong(index, ((Boolean) value) ? 1 : 0);
            } else if (value instanceof Integer || value instanceof Long) {
                statement.bindLong(index, ((Number) value).longValue());
            } else if (value instanceof Number) {
                statement.bindDouble(index, ((Number) value).doubleValue());
            } else {
                statement.bindString(index, value.toString());
            }
        }
    }
}
