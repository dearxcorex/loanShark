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
  login: {
    title: "เข้าสู่ระบบ",
    subtitle: "ใช้เบอร์โทรศัพท์และรหัสผ่านของคุณ",
    phone: "เบอร์โทรศัพท์",
    phonePlaceholder: "08x-xxx-xxxx",
    phoneInvalid: "กรุณากรอกเบอร์มือถือ 10 หลัก",
    password: "รหัสผ่าน",
    passwordRequired: "กรุณากรอกรหัสผ่าน",
    submit: "เข้าสู่ระบบ",
    submitting: "กำลังเข้าสู่ระบบ…",
    invalidCredentials: "เบอร์โทรศัพท์หรือรหัสผ่านไม่ถูกต้อง",
    tooManyAttempts: "ลองเข้าสู่ระบบผิดหลายครั้งเกินไป กรุณารอสักครู่แล้วลองใหม่",
    tooManyAttemptsMinutes: (minutes: number) =>
      `ลองเข้าสู่ระบบผิดหลายครั้งเกินไป กรุณาลองใหม่ในอีก ${minutes} นาที`,
    unavailable: "เชื่อมต่อระบบไม่ได้ กรุณาลองใหม่อีกครั้ง",
  },
  session: {
    logout: "ออกจากระบบ",
  },
  adminHome: {
    greeting: (name: string) => `สวัสดี ${name}`,
  },
};

export type Strings = typeof th;

export const t: Strings = th;
