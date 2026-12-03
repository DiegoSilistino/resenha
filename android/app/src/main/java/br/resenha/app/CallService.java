package br.resenha.app;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.os.IBinder;
import android.os.PowerManager;

/**
 * Enquanto há chamada: o Android não congela nem derruba o app com a tela bloqueada ou em outro app,
 * e o microfone continua liberado (aparece "Em chamada no Resenha" na barra de notificações).
 */
public class CallService extends Service {
    private static final String CHANNEL = "chamada";
    private PowerManager.WakeLock cpu;

    /** Liga ao entrar e desliga ao sair da chamada (a página avisa). */
    static void set(Context c, boolean on) {
        Intent intent = new Intent(c, CallService.class);
        try {
            if (on) c.startForegroundService(intent);
            else c.stopService(intent);
        } catch (RuntimeException e) {
            // Android 12+ não deixa ligar com o app em segundo plano: a chamada segue até o sistema pausar
        }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        NotificationManager nm = getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel(CHANNEL, "Chamada em andamento", NotificationManager.IMPORTANCE_LOW));
        PendingIntent open = PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
        Notification n = new Notification.Builder(this, CHANNEL)
                .setSmallIcon(R.drawable.ic_notify)
                .setContentTitle("Em chamada no Resenha")
                .setContentText("Toque para voltar à chamada.")
                .setContentIntent(open)
                .setOngoing(true)
                .setCategory(Notification.CATEGORY_CALL)
                .build();
        // sem a permissão do microfone (só ouvindo), o serviço fica do tipo "tocando mídia"
        boolean mic = checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED;
        try {
            startForeground(1, n, mic ? ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE : ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
        } catch (RuntimeException e) {
            stopSelf();
            return START_NOT_STICKY;
        }
        if (cpu == null) {
            cpu = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "resenha:chamada");
            cpu.acquire();
        }
        return START_NOT_STICKY;
    }

    @Override
    public void onDestroy() {
        if (cpu != null && cpu.isHeld()) cpu.release();
        cpu = null;
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
