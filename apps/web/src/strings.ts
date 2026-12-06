/**
 * All user-facing UI copy. Thai only for now; an English table can be added later with the same shape.
 * Components import `t` and never hard-code display text.
 */
const th = {
  app: {
    name: "LoanShark",
    tagline: "สมุดบัญชีเงินกู้",
  },
  common: {
    comingSoon: "หน้านี้กำลังพัฒนา",
    comingSoonDetail: "ส่วนนี้จะเปิดใช้งานในขั้นถัดไป",
    pickDate: "เลือกวันที่",
    loading: "กำลังตรวจสอบ…",
    apiOk: "เชื่อมต่อระบบแล้ว",
    apiError: "เชื่อมต่อระบบไม่ได้",
    apiUnexpected: "ข้อมูลตอบกลับไม่ถูกต้อง",
  },
  status: {
    paid: "ชำระแล้ว",
    approved: "อนุมัติแล้ว",
    partial: "ชำระบางส่วน",
    pending: "รอดำเนินการ",
    overdue: "เกินกำหนด",
    rejected: "ไม่อนุมัติ",
  },
  admin: {
    shellLabel: "ผู้ดูแล",
    navLabel: "เมนูผู้ดูแล",
    nav: {
      dashboard: "ภาพรวม",
      borrowers: "ผู้กู้",
      loans: "สัญญาเงินกู้",
      slips: "ตรวจสลิป",
      audit: "บันทึกการใช้งาน",
      settings: "ตั้งค่า",
    },
  },
  borrower: {
    shellLabel: "ผู้กู้",
    navLabel: "เมนูผู้กู้",
    nav: {
      home: "หน้าหลัก",
      upload: "ส่งสลิป",
      history: "ประวัติ",
    },
  },
  /** Sample copy for the dev-only component gallery (/ui). */
  kit: {
    title: "ชุดส่วนประกอบ UI",
    thaiSample: "ผู้กู้ชำระเงินงวดที่ ๓ เรียบร้อยแล้ว ยอดคงเหลือ",
    buttons: "ปุ่ม",
    primary: "บันทึกการชำระ",
    secondary: "ยกเลิก",
    outline: "ดูรายละเอียด",
    destructive: "ปฏิเสธสลิป",
    form: "แบบฟอร์ม",
    borrowerName: "ชื่อผู้กู้",
    borrowerNamePlaceholder: "เช่น สมชาย ใจดี",
    amount: "จำนวนเงิน (บาท)",
    dueDate: "วันครบกำหนด",
    frequency: "รอบการชำระ",
    frequencyPlaceholder: "เลือกรอบ",
    weekly: "รายสัปดาห์",
    monthly: "รายเดือน",
    table: "ตาราง",
    colInstallment: "งวด",
    colDue: "ครบกำหนด",
    colAmount: "ยอดเงิน",
    colStatus: "สถานะ",
    dialog: "เปิดกล่องโต้ตอบ",
    dialogTitle: "ยืนยันการอนุมัติสลิป",
    dialogBody: "เมื่ออนุมัติแล้ว ยอดเงินจะถูกนำไปตัดชำระงวดที่ค้างอยู่",
    confirm: "อนุมัติ",
    toast: "แสดงการแจ้งเตือน",
    toastMessage: "บันทึกการชำระเงินแล้ว",
  },
  home: {
    title: "เลือกพื้นที่ใช้งาน",
    admin: "สำหรับผู้ดูแล",
    borrower: "สำหรับผู้กู้",
  },
};

export type Strings = typeof th;

export const t: Strings = th;
