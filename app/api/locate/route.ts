import { api, body } from "@/lib/api";
import { setLocationFromLink } from "@/lib/auth";
import { LocateInput } from "@/lib/schemas";

// The page behind a share_my_location link posts the phone's position here. The link's token is the only credential:
// it can set this one user's delivery point once, within 15 minutes, and do nothing else.
export const POST = api(async (req) => {
  const { token, lat, lng, address } = LocateInput.parse(await body(req));
  const user = await setLocationFromLink(token, lat, lng, address);
  return { ok: true, deliver_to: user.address ? `${user.address}, ${user.city}` : user.city };
});
