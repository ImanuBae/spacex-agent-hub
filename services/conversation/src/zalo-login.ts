import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { LoginQRCallbackEventType, Zalo, type Credentials } from "zca-js";

async function main() {
  const credentialsPath = process.env.ZALO_PERSONAL_CREDENTIALS_PATH?.trim()
    ? path.resolve(process.env.ZALO_PERSONAL_CREDENTIALS_PATH.trim())
    : path.resolve(process.cwd(), "../../.local/zalo-personal.json");
  const dir = path.dirname(credentialsPath);
  const qrPath = path.join(dir, "zalo-qr.png");
  await mkdir(dir, { recursive: true });

  const zalo = new Zalo({ selfListen: false, checkUpdate: false });
  let captured: Credentials | undefined;

  const api = await zalo.loginQR({ qrPath }, async event => {
    switch (event.type) {
      case LoginQRCallbackEventType.QRCodeGenerated:
        await event.actions.saveToFile(qrPath);
        console.log(`QR code saved to: ${qrPath}`);
        console.log("Scan this QR code with your secondary Zalo account.");
        break;
      case LoginQRCallbackEventType.QRCodeScanned:
        console.log(`QR code scanned by: ${event.data.display_name}. Confirm on your phone.`);
        break;
      case LoginQRCallbackEventType.QRCodeExpired:
        console.log("QR code expired, regenerating...");
        event.actions.retry();
        break;
      case LoginQRCallbackEventType.QRCodeDeclined:
        console.error("QR login declined on phone.");
        break;
      case LoginQRCallbackEventType.GotLoginInfo:
        captured = {
          cookie: event.data.cookie,
          imei: event.data.imei,
          userAgent: event.data.userAgent,
        };
        break;
    }
  });

  const ctx = api.getContext();
  const serializedCookies = api.getCookie().toJSON()?.cookies;
  const credentials: Credentials = {
    imei: captured?.imei || ctx.imei,
    userAgent: captured?.userAgent || ctx.userAgent,
    cookie: captured?.cookie ?? serializedCookies ?? [],
    ...(ctx.language ? { language: ctx.language } : {}),
  };

  if (!credentials.imei || !credentials.userAgent || !Array.isArray(credentials.cookie) || !credentials.cookie.length) {
    throw new Error("Login succeeded but serializable credentials were incomplete.");
  }

  await writeFile(credentialsPath, JSON.stringify(credentials, null, 2), { encoding: "utf8", mode: 0o600 });
  const uid = api.getOwnId() || ctx.uid;
  console.log(`Logged in to Zalo Personal UID: ${uid}`);
  console.log(`Credentials saved to: ${credentialsPath}`);
  console.log("Add this line to services/conversation/.env:");
  console.log(`ZALO_PERSONAL_CREDENTIALS_PATH=${credentialsPath}`);
  process.exit(0);
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : "Zalo QR login failed.");
  process.exit(1);
});
