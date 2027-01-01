export async function demoFaxPdf() {
  const { PDFDocument, rgb } = await import("pdf-lib");
  const pdf = await PDFDocument.create();
  pdf.setTitle("Family Fax sample");
  const page = pdf.addPage([612, 792]);
  page.drawText("FAMILY FAX     /     DEMO", { x: 54, y: 716, size: 13, color: rgb(.14, .34, .49) });
  page.drawLine({ start: { x: 54, y: 695 }, end: { x: 558, y: 695 }, thickness: 2 });
  page.drawText("A sample fax for your household", { x: 54, y: 625, size: 32 });
  page.drawText("This one-page document lets you try Family Fax without using personal files.\nThe demo simulates delivery and saves a copy in your local archive.", {
    x: 54, y: 580, size: 14, lineHeight: 22,
  });
  return pdf.save();
}
