# Lets Todo Device Sync v1

Local-only transport. TCP `45455` or the advertised fallback port, newline-delimited JSON, UDP discovery on `45454`. No cloud endpoint is used. Windows and Android can both host or join a group. A group has one host and at most four members, regardless of platform. A device can belong to one group at a time. Members exchange through the host when it is reachable on the local network.

## Discovery

Send `{"type":"lets-todo.discover","version":1}` over UDP. The host replies with `lets-todo.service`, its device id, name, optional platform and TCP port. While manual pairing is active, the reply also includes `offerId`, the host public key and expiry. The one-time code is never included in discovery.

## Pairing

The QR payload is `lets-todo://pair?data=<base64url JSON>` and contains the offer id, one-time code, LAN addresses, port, host X25519 public key and expiry. A manual code uses the same offer.

The joining device sends `pair.request` with `version`, `offerId`, `code`, `device: { id, name, platform }` and its X25519 SPKI DER public key encoded as base64url. Both peers derive a 32-byte key with X25519 and HKDF-SHA256 (`salt = SHA256("lets-todo/pair/<offerId>/<code>")`, info `lets-todo/session/v1`). The transcript is the canonical JSON object `{ version, offerId, server, client, serverPublicKey, clientPublicKey }` in that exact key order. The joining device verifies `pair.challenge.proof = HMAC-SHA256(key, "server:" + transcript)` and independently displays `uint32be(HMAC-SHA256(key, "verify:" + transcript)[0..3]) mod 1000000` as six digits. The host records the pairing after the user confirms the displayed codes match. `pair.accepted` is the first AES-256-GCM protected frame.

## Reconnection

The member sends `session.hello` with its paired `deviceId` and a random 32-byte `clientNonce`. It answers `session.challenge` with `session.authenticate`, echoing both nonces and sending `proof = HMAC-SHA256(sessionKey, "session:<deviceId>:<clientNonce>:<serverNonce>")` as base64url. The session key uses the persisted X25519 keys and HKDF-SHA256 with `salt = SHA256(clientNonce || serverNonce)` and info `lets-todo/session/v1`.

## Secure frames and sync

Protected frames are `{ "type":"secure", "iv", "data", "tag" }`, using AES-256-GCM with a random 12-byte IV and a 16-byte tag. Repeated IVs are rejected per connection.

Inside the secure channel:

- `device.unpair` lets an authenticated member remove its own pairing from the group. The host confirms with `device.unpaired` before closing the session. A member can still clear its local pairing while offline. The host's entry stays reserved until removed from the host's device list.
- `pair.accepted` and `sync.result` may include `groupDevices`, the host's roster with ids, names, platforms and connection status. It contains presentation metadata only. Older versions can omit or ignore this field. Existing Windows host and Android member pairings keep their respective roles.
- `sync.pull` returns `sync.result` with a complete snapshot.
- `sync.push` carries `snapshot` and returns the merged snapshot. An optional `peerAppliedChanges` boolean in the returned snapshot reports whether the push changed application data on the receiving device. It is used for sync feedback. Older versions can omit or ignore it.
- Collections are tasks, task tags, habits, events, timers, habit history, timer sessions and profile.
- Private tasks, habits, events, timers and their associated history stay on the originating device.
- Every entity has a Lamport-style `{ counter, deviceId }` revision, `modifiedAt`, payload and optional tombstone (`deleted: true`). Conflicts resolve deterministically by counter, then timestamp, then device id. Returned snapshots advance the receiver clock before later offline edits.
- Device records keep `lastConnectedAt` separately from `lastSeen`. Existing records use their saved `lastSeen` or pairing time as a migration fallback.

## Local storage safety

Before a pull or merge, the shared client validates local collection and revision metadata shapes. A missing collection that still has live revisions, malformed JSON, or an unfinished-write marker stops sync rather than generating tombstones. An intentional empty collection is still valid. Multi-collection merges are marked pending before writes, roll back on synchronous storage failures, and leave the marker in place if incomplete so another process cannot silently propagate partial state. Backup restoration is serialized against sync and must run outside any pairing group. These are local safeguards; the network protocol remains version 1.
