import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import mongoose from "mongoose";
import { POST as submitInquiry } from "../app/api/inquiries/route";
import { POST as checkout } from "../app/api/bookings/hold/route";
import { mutate } from "../lib/admin/data";
import { getDefaultBeautyMenus } from "../lib/catalog/beauty-menus";
import { getPortalBooking } from "../lib/booking/portal";
import { calendarDay } from "../lib/booking/validation";
import { connectDB } from "../lib/db/connect";
import { AvailabilityBlock, Booking, Inquiry, Outbox, Payment, SeasonalOffer, ServicePackage, SiteContent } from "../lib/db/models";

test("public beauty service selection and owner-confirmed menu bookings", {skip: !process.env.TEST_MONGODB_URI}, async (t) => {
  const database = "atelier_beauty_booking_qa_" + randomUUID().replaceAll("-","");
  Object.assign(process.env, {
    STUDIO_MODE:"development", MONGODB_URI:process.env.TEST_MONGODB_URI, MONGODB_DB:database,
    TRUSTED_IP_HEADER:"x-real-ip", WHATSAPP_ARTIST_NUMBER:"919000000000",
  });
  t.mock.method(globalThis,"fetch",()=>{ throw new Error("Unexpected provider call"); });
  try {
    await connectDB();
    await Promise.all([SiteContent.init(),SeasonalOffer.init()]);
    const day = (offset:number) => calendarDay(new Date(Date.now()+offset*86400000));
    await SiteContent.create({sectionKey:"pricing_rules",payload:{extraGuestMinor:1000,includedKm:10,travelPerKmMinor:200,earlyBefore:"08:00",earlyFeeMinor:8000}});
    await SeasonalOffer.create({name:"Guest season",discountPercent:20,startDate:day(0),endDate:day(1),isActive:true});
    const menus = getDefaultBeautyMenus();
    const original = {
      ...menus.skin.services[0], id:"signature-facial", name:"Signature Facial", minPriceMinor:10000, maxPriceMinor:20000,
    };
    menus.skin.title = "Studio Skin";
    menus.skin.services = [original, {...original,id:"private-treatment",isVisible:false}];
    menus.hair.isVisible = false;
    menus.makeup.services = [{...original,id:"fixed-finish",name:"Studio Finish",minPriceMinor:7000,maxPriceMinor:7000}];
    await SiteContent.create({sectionKey:"beauty_menus", payload:menus});
    const key = "menu:skin:signature-facial";
    const form = (packageId:string, offset:number) => ({
      packageId, client:{name:"Studio guest",email:"guest@example.test",phone:"+919000000001"},
      eventDate:day(offset),slotLabel:"morning",readyByTime:"05:15",venueAddress:"Test studio",extraGuestCount:2,venueDistanceKm:12,moodboards:[],
      estimatedTotalMinor:1, estimatedMaxTotalMinor:1,serviceSelection:{ name:"Untrusted name",source:"package",durationMins:30 },pricing:{ totalAmountMinor:1 },
    });
    const post = (path:string, data:unknown, token=randomUUID(), complimentary=false) => new Request("http://studio.example.test"+path,{
      method:"POST",headers:{"content-type":"application/json","x-real-ip":"127.0.0.1","idempotency-key":token,...(complimentary?{"x-booking-intent":"complimentary"}:{})},body:JSON.stringify(data),
    });
    await t.test("hidden and unavailable items cannot be submitted; all menu checkouts stay inquiry-only",async () => {
      for(const selection of ["menu:skin:private-treatment","menu:hair:"+menus.hair.services[0].id,"menu:skin:absent"]) {
        assert.equal((await submitInquiry(post("/api/inquiries",form(selection,8)))).status,400);
      }
      for(const free of [false,true]) {
        assert.equal((await checkout(post("/api/bookings/hold",form(key,8),randomUUID(),free))).status,422);
      }
      assert.equal(await Booking.countDocuments(),0);
      assert.equal(await Payment.countDocuments(),0);
      assert.equal(await AvailabilityBlock.countDocuments(),0);
    });
    await t.test("email can be omitted or blank; a supplied invalid email is rejected", async () => {
      const input = form("menu:makeup:fixed-finish", 20);
      const { email, ...phoneContact } = input.client;
      assert.ok(email);
      for (const client of [phoneContact, { ...phoneContact, email: "  " }]) {
        const request = post("/api/inquiries", { ...input, client });
        request.headers.set("x-real-ip", "192.0.2.20");
        const response = await submitInquiry(request);
        assert.equal(response.status, 201);
        const lead = await response.json();
        const saved = await Inquiry.findById(lead.inquiryId).orFail();
        assert.equal(saved.client.email, "");
        assert.equal(saved.client.phone, phoneContact.phone);
      }
      const invalid = await submitInquiry(post("/api/inquiries", { ...input, client: { ...phoneContact, email: "invalid" } }));
      assert.equal(invalid.status, 400);
    });
    await t.test("a fixed service can be confirmed at its quoted base once timing is agreed",async () => {
      const response = await submitInquiry(post("/api/inquiries",{...form("menu:makeup:fixed-finish",12),client:{name:"Studio guest",phone:"+919000000001"}}));
      assert.equal(response.status,201);
      const lead = await response.json();
      assert.equal(lead.totalAmountMinor,17120);
      assert.equal(lead.estimatedMaxTotalMinor,17120);
      const result = await mutate("inquiries",{ action:"convert",id:lead.inquiryId,data:{durationMins:45} }) as {token:string};
      const booked = await getPortalBooking(result.token);
      assert.equal(booked?.serviceSelection?.name,"Studio Finish");
      assert.equal(booked?.client.email, "");
      assert.equal(booked?.pricing.baseMinor,7000);
      assert.equal(booked?.pricing.totalAmountMinor,7000);
      assert.equal(booked?.pricing.balanceDueMinor,7000);
    });
    await t.test("a menu range survives repricing and removal; the agreed base and duration determine the confirmed booking", async () => {
      const formKey = randomUUID();
      const input = form(key,15);
      const response = await submitInquiry(post("/api/inquiries",input,formKey));
      assert.equal(response.status,201);
      const saved = await response.json();
      assert.equal(saved.totalAmountMinor,32320);
      assert.equal(saved.estimatedMaxTotalMinor,40320);
      assert.equal(saved.depositMinor,0);
      assert.equal(saved.serviceSelection.name,"Signature Facial");
      assert.equal(saved.serviceSelection.categoryLabel,"Studio Skin");
      assert.equal(saved.serviceSelection.source,"menu");
      const draft = new URL(saved.whatsAppDraftUrl).searchParams.get("text")!;
      assert.match(draft,/Signature Facial/);
      assert.ok(draft.includes("323.2") || draft.includes("323.20"));
      assert.ok(draft.includes("403.2") || draft.includes("403.20"));
      const record = await Inquiry.findById(saved.inquiryId).orFail();
      assert.equal(record.packageId,undefined);
      assert.equal(record.quoteTerms?.extraGuestMinor,15000);
      assert.equal(record.pricing?.guestsMinor,30000);
      assert.equal(record.pricing?.earlyMinor,0);
      await SiteContent.updateOne({sectionKey:"beauty_menus"},{$set:{"payload.skin.services":[]}});
      await SiteContent.updateOne({sectionKey:"pricing_rules"},{$set:{"payload.travelPerKmMinor":9000}});
      await SeasonalOffer.updateMany({},{$set:{isActive:false}});
      const replay = await submitInquiry(post("/api/inquiries",input,formKey));
      assert.equal((await replay.json()).inquiryId,saved.inquiryId);
      assert.equal((await submitInquiry(post("/api/inquiries",input))).status,400);

      const id = saved.inquiryId;
      await mutate("inquiries",{action:"save",id,data:{readyByTime:"06:00",status:"quoted"}});
      const revised = await Inquiry.findById(id).orFail();
      assert.equal(revised.estimatedTotalMinor,32320);
      assert.equal(revised.estimatedMaxTotalMinor,40320);
      const convert = (data?:unknown) => mutate("inquiries",{action:"convert",id,data});
      await assert.rejects(convert(),{status:422});
      await assert.rejects(convert({durationMins:45}),{status:422});
      await assert.rejects(convert({durationMins:45,basePriceMinor:500}),{status:422});
      await assert.rejects(convert({durationMins:45,basePriceMinor:21000}),{status:422});
      await assert.rejects(convert({durationMins:500,basePriceMinor:15000}),{status:422});
      assert.equal(await AvailabilityBlock.countDocuments({blockDate:input.eventDate}),0);
      const results = await Promise.allSettled([convert({durationMins:45,basePriceMinor:15000}),convert({durationMins:45,basePriceMinor:16000})]);
      const wins = results.filter(result=>result.status==="fulfilled");
      assert.equal(wins.length,1);
      const {token} = wins[0].value as {token:string};
      const booking = await getPortalBooking(token);
      assert.ok(booking?.serviceSelection);
      assert.equal(booking.serviceSelection.key,key);
      assert.equal(booking.serviceSelection.durationMins,45);
      assert.equal(booking.serviceSelection.name,"Signature Facial");
      assert.equal(booking.packageId,undefined);
      const base = booking.pricing.baseMinor!;
      assert.ok([15000,16000].includes(base));
      assert.equal(booking.pricing.totalAmountMinor,base);
      assert.equal(booking.pricing.balanceDueMinor,base);
      assert.equal(booking.pricing.travelMinor,0);
      assert.equal(booking.pricing.guestsMinor,0);
      assert.equal(booking.pricing.appliedOffer,undefined);
      assert.equal(booking.pricing.earlyMinor,0);
      assert.equal(booking.pricing.depositMinor,0);
      assert.equal(await Booking.countDocuments({inquiryId:id}),1);
      assert.equal(await AvailabilityBlock.countDocuments({bookingId:booking._id}),1);
      assert.equal(await Outbox.countDocuments({bookingId:booking._id,kind:"calendar"}),1);
      const history = await Inquiry.findById(id).orFail();
      assert.equal(history.estimatedTotalMinor,32320);
      assert.equal(history.estimatedMaxTotalMinor,40320);
      assert.equal(await ServicePackage.countDocuments(),0);
    });
  } finally {
    if (mongoose.connection.name===database) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
});
