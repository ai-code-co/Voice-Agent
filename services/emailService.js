const nodemailer = require("nodemailer")

const transporter = nodemailer.createTransport({
 service: "gmail",
 auth: {
   user: "yourgmail@gmail.com",
   pass: "gmail_app_password"
 }
})

async function sendEmail(summary){

 await transporter.sendMail({
  from: "clinic@gmail.com",
  to: "patient@email.com",
  subject: "Voice Call Summary",
  text: summary
 })

}

module.exports = sendEmail