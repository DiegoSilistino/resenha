package br.resenha.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Intent;
import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;
import java.util.Map;

/**
 * Push do servidor (server/src/push/service.ts), mesmo com o app fechado. Só vem "data": a notificação é
 * montada aqui, uma por canal (a nova substitui a anterior), e tocar abre o canal.
 */
public class PushService extends FirebaseMessagingService {
    @Override
    public void onNewToken(String token) {
        MainActivity.pushTokenChanged();
    }

    @Override
    public void onMessageReceived(RemoteMessage message) {
        Map<String, String> d = message.getData();
        String tag = d.get("tag");
        String body = d.get("body");
        boolean call = "call".equals(d.get("kind"));
        String channel = call ? "chamadas" : "mensagens";

        NotificationManager nm = getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel(channel, call ? "Chamadas" : "Mensagens", NotificationManager.IMPORTANCE_HIGH));
        Intent open = new Intent(this, MainActivity.class).putExtra(MainActivity.EXTRA_PATH, d.get("path"));
        PendingIntent tap = PendingIntent.getActivity(
                this, tag == null ? 0 : tag.hashCode(), open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Notification.Builder n = new Notification.Builder(this, channel)
                .setSmallIcon(R.drawable.ic_notify)
                .setContentTitle(d.get("title"))
                .setContentText(body)
                .setStyle(new Notification.BigTextStyle().bigText(body))
                .setContentIntent(tap)
                .setAutoCancel(true)
                .setCategory(call ? Notification.CATEGORY_CALL : Notification.CATEGORY_MESSAGE);
        if (call) n.setTimeoutAfter(30_000); // o toque dura 30 s no servidor
        nm.notify(tag, 0, n.build());
    }
}
