import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/format.dart';
import '../../core/models.dart';
import '../../core/repository.dart';
import '../../core/session.dart';
import '../../core/widgets.dart';

/// Kehadiran pelatih dan staf yang bertugas di satu sesi: hadir, izin, sakit, atau alpa.
class CoachAttendancePage extends StatefulWidget {
  const CoachAttendancePage({super.key, required this.sessionId});

  final String sessionId;

  @override
  State<CoachAttendancePage> createState() => _CoachAttendancePageState();
}

class _CoachAttendancePageState extends State<CoachAttendancePage> {
  late final Repository _repo = context.read<Repository>();
  late final String _meId = context.read<SessionController>().me?.active?.userId ?? '';
  late final bool _admin = context.read<SessionController>().me?.active?.role == Role.adminSsb;
  CoachAttendanceRoster? _roster;
  Map<String, AttendanceStatus> _marks = {};
  Map<String, String?> _notes = {};
  bool _dirty = false;
  bool _saving = false;
  Object? _error;

  static const _label = {
    'admin_ssb': 'Admin SSB',
    'pelatih': 'Pelatih',
    'korlas': 'Koordinator KU',
    'official': 'Official',
    'manager': 'Manager',
    'medis': 'Medical staff',
  };

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _error = null);
    try {
      final roster = await _repo.coachRoster(widget.sessionId);
      if (!mounted) return;
      _apply(roster);
    } catch (e) {
      if (mounted) setState(() => _error = e);
    }
  }

  void _apply(CoachAttendanceRoster roster) {
    setState(() {
      _roster = roster;
      _marks = {for (final r in roster.rows) if (r.status != null) r.userId: r.status!};
      _notes = {for (final r in roster.rows) r.userId: r.note};
      _dirty = false;
    });
  }

  bool _bisaUbah(String userId) => _admin || userId == _meId;

  Future<void> _save() async {
    setState(() => _saving = true);
    try {
      final roster = await _repo.saveCoachAttendance(
        widget.sessionId,
        {for (final e in _marks.entries) if (_bisaUbah(e.key)) e.key: e.value},
        notes: _notes,
      );
      if (!mounted) return;
      _apply(roster);
      showMessage(context, 'Kehadiran pelatih tersimpan');
    } catch (e) {
      if (mounted) showMessage(context, errorText(e));
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final roster = _roster;
    return Scaffold(
      appBar: AppBar(title: const Text('Absensi pelatih')),
      body: _error != null
          ? Center(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(errorText(_error!)),
                  const SizedBox(height: 12),
                  FilledButton.tonal(onPressed: _load, child: const Text('Coba lagi')),
                ],
              ),
            )
          : roster == null
              ? const SkeletonList()
              : ListView(
                  padding: const EdgeInsets.fromLTRB(12, 12, 12, 88),
                  children: [
                    Padding(
                      padding: const EdgeInsets.fromLTRB(4, 0, 4, 12),
                      child: Text(
                        '${dayLabel(roster.sessionDate)} · ${sessionLine(ageGroup: kuShort(roster.ageGroup.name), time: roster.startTime)}',
                        style: TextStyle(color: Theme.of(context).colorScheme.outline),
                      ),
                    ),
                    if (roster.rows.isEmpty)
                      const EmptyState('Belum ada pelatih atau staf yang ditugaskan ke KU ini.')
                    else
                      for (final row in roster.rows)
                        Card(
                          child: Padding(
                            padding: const EdgeInsets.all(12),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Row(
                                  children: [
                                    CircleAvatar(child: Text(row.name.substring(0, 1).toUpperCase())),
                                    const SizedBox(width: 12),
                                    Expanded(
                                      child: Column(
                                        crossAxisAlignment: CrossAxisAlignment.start,
                                        children: [
                                          Text(row.name, style: Theme.of(context).textTheme.titleMedium),
                                          Text(
                                            [row.staffNo, _label[row.role] ?? row.role].whereType<String>().join(' · '),
                                            style: TextStyle(color: Theme.of(context).colorScheme.outline, fontSize: 13),
                                          ),
                                        ],
                                      ),
                                    ),
                                  ],
                                ),
                                const SizedBox(height: 10),
                                Wrap(
                                  spacing: 8,
                                  children: [
                                    for (final st in AttendanceStatus.values)
                                      ChoiceChip(
                                        label: Text(st.label),
                                        selected: _marks[row.userId] == st,
                                        onSelected: _bisaUbah(row.userId)
                                            ? (_) {
                                                setState(() {
                                                  _marks[row.userId] = st;
                                                  _dirty = true;
                                                });
                                              }
                                            : null,
                                      ),
                                  ],
                                ),
                                if (_bisaUbah(row.userId))
                                  TextField(
                                    maxLength: 200,
                                    decoration: const InputDecoration(labelText: 'Catatan (opsional)', isDense: true),
                                    controller: TextEditingController(text: _notes[row.userId] ?? ''),
                                    onChanged: (v) => setState(() {
                                      _notes[row.userId] = v.isEmpty ? null : v;
                                      _dirty = true;
                                    }),
                                  ),
                              ],
                            ),
                          ),
                        ),
                  ],
                ),
      floatingActionButton: roster == null
          ? null
          : FloatingActionButton.extended(
              onPressed: (_saving || !_dirty) ? null : _save,
              icon: const Icon(Icons.save_outlined),
              label: Text(_saving ? 'Menyimpan…' : 'Simpan kehadiran'),
            ),
    );
  }
}
