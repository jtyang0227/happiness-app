package kr.happiness.discovery.payment;

import kr.happiness.discovery.common.CurrentUser;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/payments")
public class PaymentController {
    private final PaymentService payments;

    public PaymentController(PaymentService payments) {
        this.payments = payments;
    }

    /** 모의 결제: outcome=SUCCESS|FAIL (진짜 PG 대신 결제 결과를 흉내 낸다). */
    @PostMapping("/{id}/confirm")
    public PaymentService.PaymentResult confirm(@PathVariable long id,
                                                @RequestHeader(value = "Idempotency-Key", required = false) String key,
                                                @RequestParam(defaultValue = "SUCCESS") String outcome) {
        return payments.confirm(CurrentUser.memberId(), id, key, !"FAIL".equalsIgnoreCase(outcome));
    }
}
