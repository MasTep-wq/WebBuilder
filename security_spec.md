# Security Specification — LokaPress Studio

## 1. Data Invariants
1. Setiap dokumen di `/users/{userId}`, `/articles/{articleId}`, `/channels/{channelId}`, dan `/scheduledPosts/{scheduleId}` terikat secara eksklusif pada `ownerId == request.auth.uid`.
2. Tidak ada operasi baca/tulis anonim atau lintas-pengguna (`allow list` selalu memverifikasi `resource.data.ownerId == request.auth.uid`).
3. Operasi tulis mewajibkan `request.auth.token.email_verified == true`.
4. `scheduledPosts` saat `create` wajib merujuk pada `articleId` dan `channelId` yang benar-benar ada di Firestore dan dimiliki oleh `request.auth.uid`.
5. Terminal State Locking:
   - `articles`: `workflowStage == 'archived'` bersifat final dan tidak dapat diubah lagi.
   - `scheduledPosts`: `status == 'published'` atau `status == 'cancelled'` bersifat final dan tidak dapat dimodifikasi ulang.
6. Field `ownerId` dan `createdAt` bersifat immutable setelah dokumen dibuat, serta `createdAt == request.time` pada `create` dan `updatedAt == request.time` pada `create` maupun `update`.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Read/List**: `list /articles` tanpa `request.auth` -> `PERMISSION_DENIED`.
2. **Cross-Tenant List Scraping**: `list /articles` tanpa filter `where('ownerId', '==', uid)` -> `PERMISSION_DENIED`.
3. **Identity Spoofing on Create**: `create /articles/{id}` dengan `ownerId: "other_uid"` -> `PERMISSION_DENIED`.
4. **Shadow Field Injection**: `create /articles/{id}` menyertakan field liar `isAdmin: true` -> `PERMISSION_DENIED`.
5. **Unverified Email Write**: `create /channels/{id}` dengan `email_verified: false` -> `PERMISSION_DENIED`.
6. **ID Poisoning**: `create /articles/invalid$$id_over_128_chars...` -> `PERMISSION_DENIED`.
7. **Array Exhaustion (Denial of Wallet)**: `create /articles/{id}` dengan `secondaryKeywords` berisi 25 item (> 15) -> `PERMISSION_DENIED`.
8. **Client Timestamp Forgery**: `create /articles/{id}` dengan `createdAt` client manual bukan `request.time` -> `PERMISSION_DENIED`.
9. **Owner Mutation on Update**: `update /channels/{id}` mengubah `ownerId` -> `PERMISSION_DENIED`.
10. **Orphaned Schedule Create**: `create /scheduledPosts/{id}` merujuk `articleId` milik pengguna lain atau tidak ada -> `PERMISSION_DENIED`.
11. **Terminal State Bypass**: `update /scheduledPosts/{id}` saat `existing().status == 'published'` mencoba mengubah `status` ke `'pending'` -> `PERMISSION_DENIED`.
12. **PII / Credential Cross-Read**: `get /channels/{otherUserChannelId}` oleh user terautentikasi lain -> `PERMISSION_DENIED`.
