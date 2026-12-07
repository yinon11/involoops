import assert from "node:assert/strict";
import { generateKeyPairSync, createSign } from "node:crypto";
import { test } from "node:test";

import { isSnsUrl, snsStringToSign, verifySnsMessage, type SnsEnvelope } from "./sns-verify.ts";

test("only https SNS hosts count as SNS URLs", () => {
  assert.equal(isSnsUrl("https://sns.eu-west-1.amazonaws.com/SimpleNotificationService-x.pem"), true);
  assert.equal(isSnsUrl("https://sns.cn-north-1.amazonaws.com.cn/x"), true);
  assert.equal(isSnsUrl("http://sns.eu-west-1.amazonaws.com/x"), false);
  assert.equal(isSnsUrl("https://sns.eu-west-1.amazonaws.com.evil.com/x"), false);
  assert.equal(isSnsUrl("https://evil.com/sns.eu-west-1.amazonaws.com"), false);
  assert.equal(isSnsUrl("https://sns.eu-west-1.amazonaws.com:8443/x"), false);
  assert.equal(isSnsUrl("http://169.254.169.254/latest/meta-data"), false);
  assert.equal(isSnsUrl(undefined), false);
});

test("string to sign follows the SNS field order and skips a missing Subject", () => {
  const msg: SnsEnvelope = {
    Type: "Notification",
    MessageId: "m",
    TopicArn: "arn",
    Message: "body",
    Timestamp: "t",
  };
  assert.equal(snsStringToSign(msg), "Message\nbody\nMessageId\nm\nTimestamp\nt\nTopicArn\narn\nType\nNotification\n");
  assert.equal(snsStringToSign({ ...msg, Type: "SubscriptionConfirmation" }), null, "Token and SubscribeURL are required");
  assert.equal(snsStringToSign({ ...msg, Type: "Other" }), null);
});

test("unsigned, badly signed and off-host messages are refused without a fetch", async () => {
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const msg: SnsEnvelope = {
    Type: "SubscriptionConfirmation",
    MessageId: "m",
    Token: "tok",
    TopicArn: "arn",
    Message: "confirm",
    SubscribeURL: "http://169.254.169.254/",
    Timestamp: "t",
    SignatureVersion: "2",
    SigningCertURL: "https://attacker.example/cert.pem",
  };
  const signer = createSign("RSA-SHA256");
  signer.update(snsStringToSign(msg)!);
  const signature = signer.sign(privateKey, "base64");

  assert.equal(await verifySnsMessage(msg), false, "no signature");
  assert.equal(await verifySnsMessage({ ...msg, Signature: signature }), false, "cert not on an SNS host");
  assert.equal(
    await verifySnsMessage({ ...msg, Signature: signature, SignatureVersion: "3", SigningCertURL: "https://sns.us-east-1.amazonaws.com/c.pem" }),
    false,
    "unknown signature version",
  );
});
