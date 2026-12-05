import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'package:package_info_plus/package_info_plus.dart';
import 'package:provider/provider.dart';

import '../../core/dialogs.dart';
import '../../core/outbox.dart';
import '../../core/repo_extras.dart';
import '../../core/session.dart';
import '../../core/widgets.dart';
import '../extras/extras_menu.dart';
import '../platform/biometric.dart';
import '../platform/links.dart';
import '../platform/outbox_notices.dart';
import '../platform/push_service.dart';
import 'account_dialogs.dart';

class AccountPage extends StatefulWidget {
  const AccountPage({super.key});

  @override
  State<AccountPage> createState() => _AccountPageState();
}

class _AccountPageState extends State<AccountPage> {
  late final Future<PackageInfo> _info = PackageInfo.fromPlatform();

  Future<void> _logout() async {
    final pending = context.read<Outbox>().pending;
    final ok = await showConfirm(
      context,
      icon: Icons.logout_rounded,
      title: 'Keluar dari akun?',
      message: pending > 0
          ? 'Ada $pending perubahan yang belum terkirim di perangkat ini dan akan hilang jika Anda keluar. Anda perlu masuk lagi untuk memakai aplikasi.'
          : 'Anda perlu masuk lagi untuk memakai aplikasi.',
      confirmLabel: 'Ya, keluar',
      destructive: true,
    );
    if (ok && mounted) await context.read<SessionController>().logout();
  }

  /// Foto profil: ambil dari kamera atau galeri (diperkecil di perangkat supaya muat batas 2 MB), atau hapus.
  Future<void> _changePhoto() async {
    final session = context.read<SessionController>();
    final repo = ExtrasRepository.of(context);
    final hasPhoto = session.me?.photoV != null;
    final choice = await showModalBottomSheet<String>(
      context: context,
      builder: (c) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            ListTile(leading: const Icon(Icons.photo_camera_outlined), title: const Text('Ambil foto'), onTap: () => Navigator.pop(c, 'camera')),
            ListTile(leading: const Icon(Icons.photo_library_outlined), title: const Text('Pilih dari galeri'), onTap: () => Navigator.pop(c, 'gallery')),
            if (hasPhoto) ListTile(leading: const Icon(Icons.delete_outline), title: const Text('Hapus foto'), onTap: () => Navigator.pop(c, 'delete')),
          ],
        ),
      ),
    );
    if (choice == null || !mounted) return;
    try {
      if (choice == 'delete') {
        await repo.deleteMyPhoto();
      } else {
        final file = await ImagePicker().pickImage(source: choice == 'camera' ? ImageSource.camera : ImageSource.gallery, maxWidth: 1024, maxHeight: 1024, imageQuality: 85);
        if (file == null) return;
        await repo.uploadMyPhoto(await file.readAsBytes(), file.name);
      }
      await session.refresh();
      if (mounted) showMessage(context, choice == 'delete' ? 'Foto dihapus.' : 'Foto profil disimpan.');
    } catch (e) {
      if (mounted) showMessage(context, errorText(e));
    }
  }

  Future<void> _toggleBiometric(BiometricController bio, bool value) async {
    if (!value) return bio.disable();
    final email = context.read<SessionController>().me?.email;
    if (email == null) return;
    if (await EnableBiometricDialog.show(context, email: email) && mounted) showMessage(context, 'Masuk biometrik aktif. Dipakai di halaman masuk.');
  }

  Future<void> _toggleNotifications(PushService push, bool value) async {
    await push.setEnabled(value);
    if (mounted && value && push.permissionDenied) {
      showMessage(context, 'Izin notifikasi ditolak. Aktifkan lewat pengaturan perangkat.');
    }
  }

  Future<void> _flush(Outbox outbox) async {
    await outbox.flush();
    if (!mounted) return;
    showMessage(context, outbox.pending == 0 ? 'Semua perubahan sudah terkirim.' : 'Belum terkirim. Periksa sinyal Anda lalu coba lagi.');
  }

  @override
  Widget build(BuildContext context) {
    final s = context.watch<SessionController>();
    final push = context.watch<PushService>();
    final bio = context.watch<BiometricController>();
    final outbox = context.watch<Outbox>();
    final notices = context.watch<OutboxNotices>();
    final scheme = Theme.of(context).colorScheme;
    final me = s.me;
    final active = me?.active;
    final notifSubtitle = !push.available
        ? 'Belum tersedia di versi aplikasi ini'
        : push.permissionDenied
            ? 'Izin ditolak di pengaturan perangkat'
            : push.enabled
                ? 'Aktif di perangkat ini'
                : 'Mati di perangkat ini';
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Card(
          child: ListTile(
            leading: Stack(
              clipBehavior: Clip.none,
              children: [
                ProfileAvatar(name: me?.name ?? '', photoV: me?.photoV),
                Positioned(
                  right: -4,
                  bottom: -4,
                  child: CircleAvatar(radius: 11, backgroundColor: scheme.primary, child: Icon(Icons.photo_camera, size: 13, color: scheme.onPrimary)),
                ),
              ],
            ),
            title: Text(me?.name ?? ''),
            subtitle: Text(me?.email ?? ''),
            trailing: active == null
                ? null
                : IconButton(
                    tooltip: 'Ubah nama',
                    icon: const Icon(Icons.edit_outlined),
                    onPressed: () async {
                      if (await EditNameDialog.show(context, current: me?.name ?? '') && context.mounted) showMessage(context, 'Nama disimpan.');
                    },
                  ),
            onTap: active == null ? null : _changePhoto,
          ),
        ),
        if (active != null)
          Card(
            child: ListTile(
              leading: const Icon(Icons.shield_outlined),
              title: Text(active.ssbName),
              subtitle: Text(active.role.label),
              trailing: (me?.memberships.length ?? 0) > 1 ? TextButton(onPressed: s.showSsbPicker, child: const Text('Ganti')) : null,
            ),
          ),
        if (active != null) Card(clipBehavior: Clip.antiAlias, child: ExtrasMenu(role: active.role)),
        Card(
          clipBehavior: Clip.antiAlias,
          child: Column(
            children: [
              SwitchListTile(
                secondary: const Icon(Icons.notifications_outlined),
                title: const Text('Notifikasi'),
                subtitle: Text(notifSubtitle),
                value: push.available && push.enabled && !push.permissionDenied,
                onChanged: push.available ? (v) => _toggleNotifications(push, v) : null,
              ),
              if (s.hasPassword)
                SwitchListTile(
                  secondary: const Icon(Icons.fingerprint),
                  title: const Text('Masuk dengan biometrik'),
                  subtitle: Text(!bio.available ? 'Perangkat belum punya sidik jari atau wajah terdaftar' : bio.enabled ? 'Aktif di perangkat ini' : 'Mati di perangkat ini'),
                  value: bio.enabled,
                  onChanged: bio.available ? (v) => _toggleBiometric(bio, v) : null,
                ),
              if (active != null)
                ListTile(
                  leading: const Icon(Icons.chat_outlined),
                  title: const Text('Nomor WhatsApp'),
                  subtitle: Text(me?.whatsapp == null || me!.whatsapp!.isEmpty ? 'Belum diisi' : me.whatsapp!),
                  trailing: const Icon(Icons.edit_outlined),
                  onTap: () async {
                    if (await WhatsappDialog.show(context, current: me?.whatsapp) && context.mounted) showMessage(context, 'Nomor WhatsApp disimpan.');
                  },
                ),
              ListTile(
                leading: const Icon(Icons.lock_outline),
                title: Text(s.hasPassword ? 'Ganti kata sandi' : 'Buat kata sandi'),
                trailing: const Icon(Icons.chevron_right),
                onTap: () async {
                  if (await ChangePasswordDialog.show(context) && context.mounted) {
                    showMessage(context, s.hasPassword ? 'Kata sandi diganti. Perangkat lain perlu masuk ulang.' : 'Kata sandi dibuat.');
                  }
                },
              ),
            ],
          ),
        ),
        if (outbox.pending > 0 || notices.recent.isNotEmpty)
          Card(
            clipBehavior: Clip.antiAlias,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                if (outbox.pending > 0)
                  ListTile(
                    leading: const Icon(Icons.cloud_upload_outlined),
                    title: Text('${outbox.pending} perubahan menunggu sinyal'),
                    subtitle: Text(outbox.items.map((i) => i.label ?? i.key).join(', '), maxLines: 2, overflow: TextOverflow.ellipsis),
                    trailing: TextButton(onPressed: () => _flush(outbox), child: const Text('Kirim sekarang')),
                  ),
                if (notices.recent.isNotEmpty) ...[
                  ListTile(
                    leading: Icon(Icons.error_outline, color: scheme.error),
                    title: const Text('Perubahan yang ditolak server'),
                    trailing: TextButton(onPressed: notices.clear, child: const Text('Hapus')),
                  ),
                  for (final m in notices.recent)
                    Padding(
                      padding: const EdgeInsets.fromLTRB(72, 0, 16, 8),
                      child: Text(m, style: TextStyle(color: scheme.error, fontSize: 13)),
                    ),
                ],
              ],
            ),
          ),
        const SizedBox(height: 16),
        OutlinedButton.icon(onPressed: _logout, icon: const Icon(Icons.logout), label: const Text('Keluar')),
        const SizedBox(height: 8),
        Center(
          child: TextButton(
            onPressed: () async {
              if (!await openExternal(privacyUrl()) && context.mounted) showMessage(context, 'Tidak bisa membuka browser.');
            },
            child: const Text('Kebijakan privasi'),
          ),
        ),
        TextButton.icon(
          onPressed: () => DeleteAccountDialog.show(context),
          style: TextButton.styleFrom(foregroundColor: scheme.error),
          icon: const Icon(Icons.delete_outline),
          label: const Text('Hapus akun'),
        ),
        const SizedBox(height: 8),
        FutureBuilder<PackageInfo>(
          future: _info,
          builder: (context, snap) => snap.hasData
              ? Text('Family United versi ${snap.data!.version} (${snap.data!.buildNumber})', textAlign: TextAlign.center, style: TextStyle(color: scheme.outline, fontSize: 12))
              : const SizedBox.shrink(),
        ),
      ],
    );
  }
}
