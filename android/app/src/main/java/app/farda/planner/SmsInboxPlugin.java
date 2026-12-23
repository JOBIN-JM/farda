package app.farda.planner;

import android.Manifest;
import android.database.Cursor;
import android.net.Uri;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/**
 * Reads the newest messages of the phone's SMS inbox (sender, text, time) so the app can pick out the bank's
 * messages itself. Nothing is sent anywhere and nothing is stored here: the web side keeps only amount, day and note.
 */
@CapacitorPlugin(
    name = "SmsInbox",
    permissions = { @Permission(strings = { Manifest.permission.READ_SMS }, alias = "sms") }
)
public class SmsInboxPlugin extends Plugin {

    @PluginMethod
    public void readRecent(PluginCall call) {
        if (getPermissionState("sms") != PermissionState.GRANTED) {
            requestPermissionForAlias("sms", call, "smsPermissionResult");
            return;
        }
        read(call);
    }

    @PermissionCallback
    private void smsPermissionResult(PluginCall call) {
        if (getPermissionState("sms") == PermissionState.GRANTED) {
            read(call);
        } else {
            call.reject("permission_denied");
        }
    }

    private void read(PluginCall call) {
        Integer asked = call.getInt("limit", 40);
        int limit = Math.max(1, Math.min(asked == null ? 40 : asked, 200));
        Cursor cursor = null;
        try {
            cursor = getContext()
                .getContentResolver()
                .query(
                    Uri.parse("content://sms/inbox"),
                    new String[] { "address", "body", "date" },
                    null,
                    null,
                    "date DESC LIMIT " + limit
                );
            JSArray list = new JSArray();
            if (cursor != null) {
                int addressColumn = cursor.getColumnIndex("address");
                int bodyColumn = cursor.getColumnIndex("body");
                int dateColumn = cursor.getColumnIndex("date");
                while (cursor.moveToNext()) {
                    JSObject row = new JSObject();
                    row.put("address", cursor.getString(addressColumn));
                    row.put("body", cursor.getString(bodyColumn));
                    row.put("date", cursor.getLong(dateColumn));
                    list.put(row);
                }
            }
            JSObject result = new JSObject();
            result.put("messages", list);
            call.resolve(result);
        } catch (Exception error) {
            call.reject("read_failed", error);
        } finally {
            if (cursor != null) cursor.close();
        }
    }
}
