# DETWIL 0.8: เข้าสู่ระบบด้วยบัญชี Google

สมาชิกสมัครและเข้าสู่ระบบด้วยบัญชี Google ไม่มีรหัสผ่านแล้ว ข้อมูลอื่นตอนสมัครยังเหมือนเดิม คือชื่อ-สกุล บทบาท และโรงเรียน อีเมลสมาชิกคืออีเมลของบัญชี Google ที่ Google ยืนยันแล้ว

## ทำงานอย่างไร

1. เบราว์เซอร์แสดงปุ่ม Google และขอเลข nonce ครั้งเดียวจาก `/api/auth/google` เลขนี้เก็บใน cookie แบบ HttpOnly
2. Google ส่ง ID token กลับมา เว็บฝั่ง server (Vercel) ตรวจลายเซ็นกับกุญแจสาธารณะของ Google และตรวจ `aud`, `iss`, วันหมดอายุ, nonce และ `email_verified` ตาม[คู่มือ Google](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token)
3. Vercel ส่งเฉพาะตัวตนที่ตรวจแล้ว (รหัสบัญชี Google, อีเมล, ชื่อ) ไป Apps Script พร้อมรหัสเชื่อมต่อลับ Apps Script ไม่เชื่อข้อมูลที่ส่งมาจากเบราว์เซอร์โดยตรง
4. Apps Script หาสมาชิกจากอีเมล แล้วผูกกับรหัสบัญชี Google (`sub`) ครั้งแรกที่เข้าสู่ระบบ ครั้งต่อไปต้องเป็นบัญชี Google เดิมเท่านั้น แม้อีเมลตรงแต่เป็นบัญชีอื่นก็เข้าไม่ได้

ตอนผูกบัญชีครั้งแรก ระบบลบ hash รหัสผ่านเดิมและยกเลิก session เดิมทั้งหมด ชีตเก็บเฉพาะ hash ของรหัสบัญชี Google ใน `AUTH_CREDENTIALS` (PasswordAlgorithm = `GOOGLE_SUB_V1`) ไม่เก็บ ID token ไม่เพิ่มตาราง ยังเป็น 30 ตารางเหมือนเดิม

Apps Script รับคำขอเฉพาะเมื่อมีรหัสเชื่อมต่อ `DETWIL_GATEWAY_SECRET` ที่ถูกต้อง ใครเรียก URL `/exec` ตรง ๆ โดยไม่มีรหัสนี้จะได้ `FORBIDDEN` ทุกคำสั่ง ซึ่งปิดช่องที่เคยมีว่า Apps Script เรียกตรงได้จากภายนอก

## ตั้งค่าครั้งแรก (ทำครั้งเดียว)

### 1. สร้าง OAuth Client ID ใน Google Cloud

ใช้บัญชี Google ของผู้ดูแลระบบ ตาม[ขั้นตอนของ Google](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid)

1. เปิด [Google Cloud Console](https://console.cloud.google.com/) สร้างโปรเจกต์ใหม่ เช่น `DETWIL` หรือเลือกโปรเจกต์เดิม
2. ไปที่ **Google Auth Platform** แล้วตั้งหน้าขอความยินยอม: ชื่อแอป `DETWIL`, อีเมลติดต่อ, กลุ่มผู้ใช้ **External**
3. ที่ **Audience** กด **Publish app** ให้สถานะเป็น **In production** ถ้าค้างไว้ที่ Testing จะเข้าได้เฉพาะบัญชีทดสอบที่เพิ่มไว้ ระบบขอแค่ชื่อ อีเมล และรูปโปรไฟล์ (openid, email, profile) ซึ่งไม่ต้องส่ง Google ตรวจแอป
4. ที่ **Clients** กด **Create client** เลือก **Web application**
5. ใน **Authorized JavaScript origins** ใส่ 3 รายการ
   - `https://detwil-kru.vercel.app`
   - `http://localhost`
   - `http://localhost:3000`
6. ไม่ต้องใส่ Redirect URI เพราะปุ่มใช้หน้าต่าง popup
7. คัดลอก **Client ID** ที่ลงท้าย `.apps.googleusercontent.com` ไม่ต้องใช้ Client secret และอย่าใส่ไว้ที่ใด

ปุ่มใช้ได้เฉพาะโดเมนที่อยู่ในรายการ ถ้าจะทดสอบบน Preview URL ของ Vercel ต้องเพิ่มโดเมนนั้นด้วย

### 2. อัปโหลดโค้ด Apps Script (ยังไม่ deploy)

1. สำรองโปรเจกต์ Apps Script รุ่นที่ใช้อยู่
2. อัปโหลดไฟล์ในโฟลเดอร์ `apps-script` ทั้งหมดและ `appsscript.json` ถ้าใช้ clasp ให้ `clasp push` (ไฟล์ที่ลบแล้วจะหายตาม) ถ้าแก้ใน Editor:
   - แทนที่ `AuthService.gs`, `Code.gs`, `Config.gs`, `WorkService.gs`, `MembershipService.gs`, `SchoolRegistration.gs`
   - เพิ่ม `FileService.gs` ถ้ายังไม่มี (มาจากรุ่น 0.7)
   - **ลบ `RecoveryService.gs`** ออกจาก Editor ถ้าไม่ลบจะมีฟังก์ชันชื่อซ้ำและระบบกู้รหัสเก่าค้างอยู่
3. ถ้าระบบจริงยังเป็น 0.6 ให้ทำขั้นเตรียมของ 0.7 ก่อน: รัน `DETWIL_prepareFileViewer` แล้วกดอนุญาตสิทธิ์ ดู[คู่มือหน้าเว็บจากไฟล์](document-websites-th.md#อัปเดตระบบเดิม)

### 3. สร้างรหัสเชื่อมต่อ

1. ใน Editor เลือกฟังก์ชัน `DETWIL_prepareGoogleSignIn` แล้วกด **Run** ด้วยบัญชีเจ้าของระบบ (Super Admin)
2. ผลใน Execution log ต้องมี `"gatewaySecret": "สร้างใหม่แล้ว"` หรือ `"มีอยู่แล้ว"` ฟังก์ชันนี้ไม่พิมพ์รหัสออกมา
3. เปิด **Project Settings → Script Properties** คัดลอกค่า `DETWIL_GATEWAY_SECRET`

รันซ้ำได้ ไม่สร้างรหัสใหม่ทับของเดิม และไม่แก้ข้อมูลสมาชิก

### 4. ตั้งค่า Vercel

ใน Vercel → Project → **Settings → Environment Variables** เพิ่ม 2 ค่า สำหรับ Production (และ Preview ถ้าใช้)

| Key | Value |
| --- | --- |
| `GOOGLE_CLIENT_ID` | Client ID จากขั้นที่ 1 |
| `APPS_SCRIPT_SHARED_SECRET` | ค่า `DETWIL_GATEWAY_SECRET` จากขั้นที่ 3 (ติ๊ก Sensitive) |

ใส่ 2 ค่านี้ใน `web/.env.local` ด้วยถ้าจะรันในเครื่อง ห้ามนำรหัสเชื่อมต่อเข้า Git แชต หรือเอกสาร

### 5. เผยแพร่: เว็บก่อน แล้ว Apps Script ทันที

Apps Script รุ่นเก่าไม่สนใจรหัสเชื่อมต่อที่เว็บรุ่นใหม่ส่งไป หน้าสาธารณะจึงยังเปิดได้ระหว่างรอ แต่ถ้า deploy Apps Script ก่อน เว็บรุ่นเก่าจะเรียกข้อมูลไม่ได้ทั้งเว็บจนกว่าเว็บใหม่จะขึ้น

1. Push โค้ดเว็บไป GitHub `main` แล้วรอ Vercel ขึ้นสถานะ **Ready**
2. ทันทีหลังจากนั้น ใน Apps Script ไปที่ **Deploy → Manage deployments** แก้ deployment เดิม เลือก **New version** แล้วกด Deploy URL ไม่เปลี่ยน
3. ระหว่างขั้น 1 กับ 2 (ราว 1–2 นาที) การเข้าสู่ระบบจะยังไม่ทำงาน

### 6. ตรวจหลังเผยแพร่

1. เปิด `https://detwil-kru.vercel.app/api/health` ต้องเห็น `0.8.0-google-sign-in` และ `"googleSignIn": { "clientConfigured": true, "gatewayConfigured": true }`
2. เปิด `/studio` ด้วยหน้าต่างไม่ระบุตัวตน กดปุ่ม Google ด้วยบัญชีของอีเมลผู้ดูแลระบบ ต้องเข้าได้และเห็นบทบาทเดิม
3. รัน `DETWIL_prepareGoogleSignIn` อีกครั้ง `ownerGoogleLinked` ต้องเป็น `true`
4. ทดลองสมัครด้วยบัญชี Google อีกบัญชีที่ `/register` แล้วลบหรือปิดบัญชีทดสอบนั้นเมื่อเสร็จ

## สมาชิกเดิม

- เข้าสู่ระบบด้วยบัญชี Google **ของอีเมลเดียวกับที่สมัครไว้** ระบบผูกให้เองในครั้งแรก ไม่ต้องสมัครใหม่ ผลงานและบทบาทเดิมอยู่ครบ
- ถ้าอีเมลที่สมัครไว้ไม่ใช่บัญชี Google มีสองทาง
  - สมาชิก[สร้างบัญชี Google ด้วยอีเมลเดิม](https://accounts.google.com/signup) โดยเลือก "ใช้อีเมลปัจจุบันของฉันแทน"
  - หรือผู้ดูแลเปลี่ยนอีเมลให้ ที่ `/studio` → โรงเรียนและบัญชีผู้ใช้ → **เปลี่ยนบัญชี Google ของสมาชิก** ใส่อีเมล Google ใหม่ ระบบยกเลิกการผูกเดิมและ session เดิม สมาชิกเข้าสู่ระบบด้วยบัญชีใหม่ได้ทันที
- ถ้าสมาชิกเปลี่ยนไปใช้บัญชี Google อื่น หรือลบแล้วสร้างบัญชีใหม่ จะเห็นข้อความว่าบัญชีไม่ตรง ให้ผู้ดูแลใช้ **เปลี่ยนบัญชี Google ของสมาชิก** (ใส่อีเมลเดิมก็ได้) เพื่อผูกใหม่
- หน้า `/forgot-password`, `/reset-password` และ `/activate` ส่งต่อไป `/studio` แล้ว ตาราง `PASSWORD_RESET_REQUESTS` ยังอยู่แต่ไม่ใช้

## ผู้ดูแลระบบเข้าไม่ได้

หน้าเว็บเปลี่ยนบัญชี Google ของ Super Admin ไม่ได้ ใช้บัญชี Google เจ้าของระบบใน Apps Script Editor แทน

1. รัน `DETWIL_resetMyGoogleLink` ฟังก์ชันนี้ยกเลิกการผูกของบัญชีเจ้าของที่กำลังรัน และยกเลิก session ทั้งหมดของบัญชีนั้น
2. เข้า `/studio` ด้วยบัญชี Google ของอีเมลเจ้าของระบบ ระบบจะผูกให้ใหม่

## เปลี่ยนรหัสเชื่อมต่อ (เมื่อสงสัยว่ารั่ว)

1. ลบ `DETWIL_GATEWAY_SECRET` ใน Script Properties แล้วรัน `DETWIL_prepareGoogleSignIn` เพื่อสร้างค่าใหม่
2. ใส่ค่าใหม่ใน Vercel `APPS_SCRIPT_SHARED_SECRET` แล้ว Redeploy
3. ระหว่างสองขั้นนี้เว็บเรียก Apps Script ไม่ได้ ควรทำนอกเวลาใช้งาน

## ย้อนกลับ

ใน Vercel ใช้ **Instant Rollback** กลับ deployment ก่อนหน้า และใน Apps Script เลือก version ก่อนหน้าใน Manage deployments **สมาชิกที่เข้าสู่ระบบด้วย Google แล้วจะไม่มีรหัสผ่านเดิม** หลังย้อนกลับต้องตั้งรหัสใหม่ด้วยระบบกู้บัญชีของรุ่นเดิม

## ข้อจำกัด

- ต้องใช้บัญชี Google และเบราว์เซอร์ที่เปิด popup ได้ ถ้าโรงเรียนบล็อก `accounts.google.com` จะเข้าสู่ระบบไม่ได้
- อีเมลบัญชี Google Workspace ของหน่วยงานใช้ได้ ถ้าผู้ดูแล Workspace อนุญาตให้ใช้ Sign in with Google กับแอปภายนอก
- เว็บจำกัดความถี่การเข้าสู่ระบบต่อ IP แบบ memory ต่อ Vercel instance เท่านั้น ยังไม่ใช่ระบบกันการยิงแบบกระจาย
- ทดสอบอัตโนมัติด้วย token ที่สร้างในเครื่องและกุญแจจำลอง ยังต้องทดลองกับบัญชี Google จริงตามขั้นที่ 6
- ฟอนต์สากล (Plus Jakarta Sans, Prompt และ Noto Sans Thai) ถูกรวมไว้ในเว็บตอน build ผู้เข้าชมไม่ต้องโหลดฟอนต์จาก Google
